"""V4 HTTP, save rollback and adapter parity evidence."""
import copy
import json
from pathlib import Path
import tempfile
import threading
import unittest
import urllib.request
import urllib.error
from unittest.mock import patch

from chonoi.contract import load_contract
from chonoi.live import LiveGame,LiveServer,default_save_path
from chonoi.rulesets import VERSION_V4,load_features,apply_ruleset
from chonoi.runner import Session
from chonoi.inputs import InputState
from chonoi.errors import BadInput
from chonoi import checkpoint as cp


class LiveV4Tests(unittest.TestCase):
    def game(self,mode="day",scenario=None,save=None,days=1):
        c=load_contract()
        return LiveGame(mode,c["tuning"],scenario or {},1,days=days,contract=c,features=load_features(VERSION_V4),save_path=save)

    def command(self,g,name,data,action=None):
        return g.command_v4({"action_id":action or name,"run_id":g.run_id,"expected_revision":g.session.sim.revision if g.session.sim.gate else None,"day":g.session.sim.day,"command":name,"data":data})

    def to_landing(self, g):
        self.command(g, 'morning.start', {'route':'shore', 'appointments':[]})
        g.inputs.set(interact=True); g._tick_once()
        self.assertEqual(g.session.sim.gate, 'landing')

    def to_shop(self, g):
        self.to_landing(g)
        self.command(g, 'landing.commit', {'servings':[], 'sell':{}, 'abandon_appointments':[], 'empty_shift':'close'})
        g.inputs.set(interact=False); g._tick_once()
        self.assertEqual(g.session.sim.gate, 'shop')

    def test_s08_all_gate_and_restart_failures_preserve_graph_identity_then_retry(self):
        for name in ('morning.start', 'landing.commit', 'shop.buy', 'shop.finish', 'restart'):
            for fault in ('limit', 'io'):
                with self.subTest(command=name, fault=fault), tempfile.TemporaryDirectory() as directory:
                    g = self.game(save=str(Path(directory)/'profile.json'), days=2,
                                  scenario={'day':{'money':10000}})
                    if name == 'landing.commit': self.to_landing(g)
                    elif name in ('shop.buy', 'shop.finish'): self.to_shop(g)
                    elif name == 'restart':
                        self.command(g, 'morning.start', {'route':'shore', 'appointments':[]})
                        g._tick_once()
                    data = {'morning.start':{'route':'shore','appointments':[]},
                            'landing.commit':{'servings':[],'sell':{},'abandon_appointments':[],'empty_shift':'close'},
                            'shop.buy':{'upgrade':'oxygen'}, 'shop.finish':{}}.get(name)
                    body = {'action_id':'fault-retry','run_id':g.run_id,'expected_revision':g.session.sim.revision,
                            'day':g.session.sim.day,'command':name,'data':data}
                    before = cp.pack(g.session)
                    refs = [g.session, g.session.sim, g.session.sim.child, g.session.sim.state,
                            g.session.sim.ids, g.session.sim.streams, g.saved_campaign, g.inputs]
                    adapter = cp.pack([g.events, g.telemetry, g.actions, g.day_results, g.selected_route])
                    epoch = g.run_id
                    invoke = g.restart if name == 'restart' else lambda: g.command_v4(body)
                    failure = patch.object(cp, 'MAX_NODES', 1) if fault == 'limit' else patch.object(cp.os, 'fsync', side_effect=OSError('disk'))
                    with failure, self.assertRaises((cp.CheckpointError, OSError)): invoke()
                    self.assertEqual(cp.pack(g.session), before)
                    self.assertEqual(cp.pack([g.events,g.telemetry,g.actions,g.day_results,g.selected_route]), adapter)
                    for actual, expected in zip([g.session,g.session.sim,g.session.sim.child,g.session.sim.state,
                                                g.session.sim.ids,g.session.sim.streams,g.saved_campaign,g.inputs], refs):
                        self.assertIs(actual, expected)
                    self.assertEqual(g.run_id, epoch)
                    self.assertEqual(json.loads(g.state_json())['save_status']['context'], 'restart' if name == 'restart' else 'gate')
                    result = invoke()
                    self.assertIsNone(g.save_error)
                    if name != 'restart':
                        committed = cp.pack(g.session)
                        self.assertEqual(invoke(), result)
                        self.assertEqual(cp.pack(g.session), committed)
                        self.assertIn('fault-retry', g.session.sim.receipts)

    def test_s09_autosave_failure_keeps_advanced_ram_cache_and_runtime_warning(self):
        for transition in ('landing', 'shop'):
            for fault in ('limit', 'io'):
                with self.subTest(transition=transition,fault=fault), tempfile.TemporaryDirectory() as directory:
                    g = self.game(save=str(Path(directory)/'profile.json'))
                    if transition == 'landing':
                        self.command(g, 'morning.start', {'route':'shore', 'appointments':[]})
                        g.inputs.set(interact=True)
                    else:
                        self.to_landing(g)
                        self.command(g,'landing.commit',{'servings':[],'sell':{},'abandon_appointments':[],'empty_shift':'close'})
                    cache, tick = g.saved_campaign, g.session.tick
                    failure = patch.object(cp,'MAX_NODES',1) if fault == 'limit' else patch.object(cp.os,'fsync',side_effect=OSError('disk'))
                    with failure: g._tick_once()
                    self.assertEqual(g.session.sim.gate, transition)
                    self.assertEqual(g.session.tick, tick + 1)
                    self.assertIs(g.saved_campaign, cache)
                    self.assertFalse(g.session.done)
                    self.assertIsNone(g.error)
                    status = json.loads(g.state_json())['save_status']
                    self.assertEqual((status['kind'],status['context']), ('write_failed','autosave'))
                    self.assertIn('Tiến độ hiện tại',status['message'])
                    self.assertEqual(status['checkpoint'],cache[1])
                    # A non-saving receipt retry cannot clear the warning.
                    old = next(iter(g.session.sim.receipts))
                    entry = next(item for item in g.session.sim.journal if item['action_id']==old)
                    g.command_v4({'action_id':old,'run_id':g.run_id,'day':entry['day'],
                                  'command':entry['command'],'data':entry['data'],'expected_revision':0})
                    self.assertEqual(g._save_status(),status)
                    g._save_checkpoint()
                    self.assertEqual(g._save_status()['kind'],'ok')
                    self.assertEqual(g.saved_campaign[0]['session'].snapshot(),g.session.snapshot())

    def test_s09_running_command_preserves_autosave_warning_and_resume_clears(self):
        with tempfile.TemporaryDirectory() as directory:
            g=self.game(save=str(Path(directory)/'profile.json'),scenario={'gather':{'hold':[{'id':'I1','kind':'ca_loc','fresh':100}]}})
            self.to_landing(g)
            self.command(g,'landing.commit',{'servings':[{'dish':'ca_loc_nuong_trui','count':1}],'sell':{},'abandon_appointments':[],'empty_shift':None})
            with patch.object(cp.os,'fsync',side_effect=OSError('disk')): g._save_checkpoint()
            status=g._save_status()
            self.command(g,'ticket.release',{'ticket':'menu:ca_loc_nuong_trui:1'},'runtime')
            self.assertEqual(g._save_status(),status)
            g.session.paused=True;g.resume_campaign()
            self.assertIsNone(g.save_error)
            self.assertNotIn('runtime',g.session.sim.receipts)

    def test_s07_s09_commit_cleanup_and_unavailable_readback_publish_once(self):
        with tempfile.TemporaryDirectory() as directory:
            g=self.game(save=str(Path(directory)/'profile.json'))
            with patch.object(cp.os,'unlink',side_effect=PermissionError('cleanup')), patch.object(g.save_store,'read',side_effect=OSError('readback must not run')):
                self.to_landing(g)
            self.assertIsNone(g.save_error)
            self.assertEqual(g.saved_campaign[1]['phase'],'quan')
            self.assertEqual(g.save_store.read()[0]['session'].snapshot(),g.saved_campaign[0]['session'].snapshot())
            self.assertIs(g.saved_campaign[0]['session'].sim.child.owner,g.saved_campaign[0]['session'].sim)

    def test_s13_initial_write_retry_and_unknown_profile_protection_are_separate(self):
        with tempfile.TemporaryDirectory() as directory:
            path=Path(directory)/'profile.json'
            with patch.object(cp.os,'fsync',side_effect=OSError('initial')):
                g=self.game(save=str(path))
            refs=(g.session.sim.ids,g.session.sim.streams,g.session.sim.state,g.run_id)
            self.assertIsNone(g.saved_campaign)
            self.assertFalse(g._profile_blocked)
            with patch.object(g.save_store,'write',wraps=g.save_store.write) as writer:
                result=self.command(g,'morning.start',{'route':'shore','appointments':[]},'initial-retry')
                self.assertEqual(writer.call_count,1)
                self.assertEqual(self.command(g,'morning.start',{'route':'shore','appointments':[]},'initial-retry'),result)
                self.assertEqual(writer.call_count,1)
            self.assertEqual(g.run_id,refs[3])
            self.assertEqual(g.session.sim.state.money,refs[2].money)
            self.assertEqual(g._save_status()['kind'],'ok')
        with tempfile.TemporaryDirectory() as directory:
            path=Path(directory)/'profile.json'
            with patch.object(cp.CheckpointStore,'_read_bytes',side_effect=PermissionError('unknown')), patch.object(cp.CheckpointStore,'write') as writer:
                g=self.game(save=str(path))
                self.assertEqual(g._save_status()['kind'],'profile_blocked')
                with self.assertRaises(cp.CheckpointError): self.command(g,'morning.start',{'route':'shore','appointments':[]})
                writer.assert_not_called()
            self.assertFalse(path.exists())

    def test_s10_s13_http_real_store_fault_retry_and_receipt(self):
        with tempfile.TemporaryDirectory() as directory:
            path=Path(directory)/'profile.json'
            with patch.object(cp.os,'fsync',side_effect=OSError('initial')): game=self.game(save=str(path))
            server=LiveServer(game,port=0)
            thread=threading.Thread(target=server.httpd.serve_forever,daemon=True);thread.start()
            body={'action_id':'http-retry','run_id':game.run_id,'expected_revision':0,'day':1,'command':'morning.start','data':{'route':'shore','appointments':[]}}
            def post():
                req=urllib.request.Request(server.url.rstrip('/')+'/v4/command',data=json.dumps(body).encode(),headers={'X-Chonoi-Client':'one','X-Chonoi-Run':str(game.run_id)},method='POST')
                try:
                    with urllib.request.urlopen(req,timeout=5) as response: return response.status,json.loads(response.read())
                except urllib.error.HTTPError as exc: return exc.code,json.loads(exc.read())
            try:
                for fault in (patch.object(cp,'MAX_NODES',1),patch.object(cp.os,'fsync',side_effect=OSError('disk'))):
                    before=cp.pack(game.session)
                    with fault: self.assertEqual(post(),(409,{'error':'save_error'}))
                    self.assertEqual(cp.pack(game.session),before)
                    self.assertEqual(json.loads(game.state_json())['save_status']['kind'],'write_failed')
                ok=post();self.assertEqual(ok[0],200)
                graph=cp.pack(game.session)
                self.assertEqual(post(),ok);self.assertEqual(cp.pack(game.session),graph)
                self.assertEqual(len(game.session.sim.receipts),1)
            finally:
                server.httpd.shutdown();server.httpd.server_close();thread.join()

    def test_s15_finished_and_recovered_presentation_is_not_an_autosave_rollback(self):
        with tempfile.TemporaryDirectory() as directory:
            path=Path(directory)/'profile.json';g=self.game(save=str(path))
            self.to_shop(g)
            with patch.object(cp.os,'fsync',side_effect=OSError('disk')):
                with self.assertRaises(OSError): self.command(g,'shop.finish',{})
            self.assertFalse(g.session.done)
            self.assertEqual(g._save_status()['context'],'gate')
            self.command(g,'shop.finish',{})
            self.assertTrue(g.session.done)
            self.assertTrue(g._save_status()['checkpoint']['finished'])
            self.assertEqual(g._save_status()['kind'],'ok')
            path.write_bytes(b'bad')
            restored=self.game(save=str(path));restored.resume_campaign()
            status=restored._save_status()
            self.assertEqual(status['kind'],'recovered')
            self.assertEqual(status['context'],'load')
            self.assertIsNone(restored.save_error)

    def test_profile_path_and_shared_layout_parity(self):
        self.assertTrue(default_save_path(load_features(VERSION_V4)).endswith("campaign-v4.json"))
        g=self.game("quan",{"stock":{"ca_loc":1}})
        h=Session("quan",apply_ruleset(load_contract()["tuning"],load_features(VERSION_V4)),{"stock":{"ca_loc":1}},1,contract_version="1.2")
        self.assertEqual(g.session.snapshot(),h.snapshot())
        data={"servings":[{"dish":"ca_loc_nuong_trui","count":1}],"sell":{},"abandon_appointments":[],"empty_shift":None}
        self.command(g,"landing.commit",data,"same")
        h.command_v4({"action_id":"same","run_id":0,"expected_revision":0,"day":1,"command":"landing.commit","data":data})
        for _ in range(200):
            g.inputs.set([1,0]);g._tick_once()
            h.step(InputState([1,0],{},set()))
        self.assertEqual(g.session.snapshot(),h.snapshot())
        self.assertEqual(g.session.sim.child._solid_boxes(),h.sim.child._solid_boxes())

    def test_checkpoint_resume_rolls_back_runtime_and_rejects_old_epoch(self):
        with tempfile.TemporaryDirectory() as directory:
            path=str(Path(directory)/"campaign-v4.json")
            g=self.game(scenario={"gather":{"hold":[{"id":"I1","kind":"ca_loc","fresh":100}]}},save=path)
            self.command(g,"morning.start",{"route":"shore","appointments":[]})
            g.inputs.set(interact=True);g._tick_once()
            self.command(g,"landing.commit",{"servings":[{"dish":"ca_loc_nuong_trui","count":1}],"sell":{},"abandon_appointments":[],"empty_shift":None})
            checkpoint=g.session.snapshot()
            epoch=g.run_id
            self.command(g,"ticket.release",{"ticket":"menu:ca_loc_nuong_trui:1"},"release")
            g.session.paused=True;g.resume_campaign()
            self.assertEqual(g.session.snapshot(),checkpoint)
            self.assertNotIn("release",g.session.sim.receipts)
            self.assertIs(g.session.sim.child.owner,g.session.sim)
            with self.assertRaises(Exception):
                g.command_v4({"action_id":"release","run_id":epoch,"expected_revision":None,"day":1,"command":"ticket.release","data":{"ticket":"menu:ca_loc_nuong_trui:1"}})
            self.assertFalse(g.inputs.advance().pressed("interact"))

    def test_checkpoint_label_and_cached_graph_follow_successful_gate_saves(self):
        with tempfile.TemporaryDirectory() as directory:
            g=self.game(save=str(Path(directory)/"campaign-v4.json"),days=2)
            before=copy.deepcopy(g.saved_campaign)
            with patch.object(g.save_store,"write",side_effect=OSError("disk full")):
                with self.assertRaises(OSError):
                    self.command(g,"morning.start",{"route":"shore","appointments":[]})
            self.assertEqual(g.saved_campaign[1],before[1])
            self.assertEqual(g.saved_campaign[0]["session"].snapshot(),before[0]["session"].snapshot())
            self.assertEqual(g.session.sim.gate,"morning")
            self.command(g,"morning.start",{"route":"shore","appointments":[]})
            self.assertEqual(g.saved_campaign[1]["phase"],"gather")
            checkpoint=g.saved_campaign[0]["session"].snapshot()
            g._tick_once()
            self.assertEqual(g.saved_campaign[0]["session"].snapshot(),checkpoint)
            g.inputs.set(interact=True);g._tick_once()
            self.assertEqual(g.saved_campaign[1]["phase"],"quan")
            self.command(g,"landing.commit",{"servings":[],"sell":{},"abandon_appointments":[],"empty_shift":"close"})
            g._tick_once()
            self.assertEqual(g.saved_campaign[1]["phase"],"shop")
            self.command(g,"shop.finish",{})
            label=json.loads(g.state_json())["saved_campaign"]
            self.assertEqual(label,{"day":2,"phase":"gather","money":0,"finished":False})
            self.assertEqual(g.saved_campaign[0]["session"].sim.day,2)
            self.assertEqual(checkpoint["phase"],"gather")

    def test_incompatible_save_is_never_overwritten(self):
        with tempfile.TemporaryDirectory() as directory:
            path=Path(directory)/"campaign-v4.json"
            g=self.game(save=str(path))
            before=path.read_bytes()
            c=load_contract();c["tuning"]["gather"]["swim_speed"]+=.01
            bad=LiveGame("day",c["tuning"],{},1,contract=c,features=load_features(VERSION_V4),save_path=str(path))
            self.assertIsNotNone(bad.save_error)
            with self.assertRaises(ValueError):
                self.command(bad,"morning.start",{"route":"shore","appointments":[]})
            self.assertEqual(before,path.read_bytes())

    def test_restart_persists_new_morning_before_runtime_is_published(self):
        with tempfile.TemporaryDirectory() as directory:
            path = str(Path(directory) / 'campaign-v4.json')
            g = self.game(save=path)
            self.command(g, 'morning.start', {'route':'shore', 'appointments':['safe']})
            old_epoch = g.run_id
            g.restart()
            self.assertEqual(g.run_id, old_epoch + 1)
            self.assertEqual(g.session.sim.gate, 'morning')
            self.assertEqual(g.saved_campaign[0]['session'].sim.gate, 'morning')
            self.assertIsNone(g.save_error)
            reloaded = self.game(save=path)
            reloaded.resume_campaign()
            self.assertEqual(reloaded.session.snapshot(), g.session.snapshot())
            self.assertEqual(reloaded.session.sim.appointments, [])
            with self.assertRaisesRegex(BadInput, 'stale run epoch'):
                g.command_v4({'action_id':'old', 'run_id':old_epoch,
                              'expected_revision':0, 'day':1, 'command':'morning.start',
                              'data':{'route':'shore', 'appointments':[]}})
            cached_session = g.saved_campaign[0]['session']
            cached = cached_session.snapshot()
            self.command(g, 'morning.start', {'route':'shore', 'appointments':[]}, 'new')
            g._tick_once()
            self.assertEqual(cached_session.snapshot(), cached)

    def test_explicit_restart_can_replace_corrupt_or_incompatible_profile(self):
        for invalid in ('corrupt', '[]', 'null', 'incompatible'):
            with self.subTest(invalid=invalid), tempfile.TemporaryDirectory() as directory:
                path = Path(directory) / 'campaign-v4.json'
                if invalid != 'incompatible':
                    path.write_text(invalid, encoding='utf-8')
                    g = self.game(save=str(path))
                else:
                    self.game(save=str(path))
                    c = load_contract()
                    c['tuning']['gather']['swim_speed'] += .01
                    g = LiveGame('day', c['tuning'], {}, 1, contract=c,
                                 features=load_features(VERSION_V4), save_path=str(path))
                self.assertIsNotNone(g.save_error)
                self.assertIsNone(g.saved_campaign)
                g.restart()
                self.assertIsNone(g.save_error)
                self.assertEqual(g.save_store.read()[0]['session'].sim.gate, 'morning')
                self.command(g, 'morning.start', {'route':'shore', 'appointments':[]})
                self.assertIsNone(g.session.sim.gate)

    def test_restart_save_failure_preserves_runtime_checkpoint_and_epoch(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / 'campaign-v4.json'
            g = self.game(save=str(path))
            self.command(g, 'morning.start', {'route':'shore', 'appointments':['safe']})
            g._tick_once()
            session, inputs, cached = g.session, g.inputs, g.saved_campaign
            before, epoch, disk = g.session.snapshot(), g.run_id, path.read_bytes()
            with patch.object(g.save_store, 'write', side_effect=OSError('disk full')):
                with self.assertRaisesRegex(OSError, 'disk full'):
                    g.restart()
            self.assertIs(g.session, session)
            self.assertIs(g.inputs, inputs)
            self.assertIs(g.saved_campaign, cached)
            self.assertEqual(g.session.snapshot(), before)
            self.assertEqual(g.run_id, epoch)
            self.assertEqual(path.read_bytes(), disk)
            g.restart()
            self.assertEqual(g.run_id, epoch + 1)
            self.assertEqual(g.session.sim.gate, 'morning')

    def test_v4_corruption_recovers_verified_backup(self):
        with tempfile.TemporaryDirectory() as directory:
            path=Path(directory)/"campaign-v4.json"
            g=self.game(save=str(path))
            self.command(g,"morning.start",{"route":"shore","appointments":[]})
            self.assertTrue(path.with_suffix(".backup").exists())
            path.write_text("corrupt",encoding="utf-8")
            restored=self.game(save=str(path))
            self.assertTrue(restored.saved_campaign[2])
            restored.resume_campaign()
            self.assertEqual(restored.session.sim.gate,"morning")

    def test_stove_seat_cooler_shared_tuning_and_collider(self):
        scenario={"day":{"money":0,"earned":0,"upgrades":{"seat":1,"stove":1,"cooler":1}},"gather":{"hold":[{"id":"I1","kind":"ca_loc","fresh":100}]}}
        g=self.game(scenario=scenario)
        self.command(g,"morning.start",{"route":"shore","appointments":["opportunity"]})
        g.inputs.set(interact=True);g._tick_once()
        self.command(g,"landing.commit",{"servings":[{"dish":"ca_loc_nuong_trui","count":1}],"sell":{},"abandon_appointments":[],"empty_shift":None})
        ticket=g.session.sim.child.tickets[0]
        self.assertEqual(ticket["deadline_tick"],1800+2700+600)
        self.assertEqual(ticket["on_time_end"],3000)
        self.assertIn((.75,3.8,.85,.68),g.session.sim.child._solid_boxes())
        g.session.sim.child.pos=[2,7]
        self.command(g,"cook.start",{"stove":"B1","ticket":ticket["ref"]})
        self.assertEqual(g.session.sim.child.stoves[0]["cook_ticks_left"],288)

    def test_http_rejects_legacy_duplicates_invalid_types_and_old_epoch(self):
        game=self.game()
        server=LiveServer(game,port=0)
        thread=threading.Thread(target=server.httpd.serve_forever,daemon=True);thread.start()
        def post(path,body,client="one",epoch=None):
            req=urllib.request.Request(server.url.rstrip("/")+path,data=body.encode() if isinstance(body,str) else json.dumps(body).encode(),headers={"X-Chonoi-Client":client,"X-Chonoi-Run":str(game.run_id if epoch is None else epoch)},method="POST")
            try:
                with urllib.request.urlopen(req,timeout=5) as response:
                    return response.status,json.loads(response.read())
            except urllib.error.HTTPError as exc:
                return exc.code,json.loads(exc.read())
        try:
            self.assertEqual(post("/cook",{})[0],409)
            self.assertEqual(post("/v4/command",'{"a":1,"a":2}')[0],400)
            envelope={"action_id":"start","run_id":game.run_id,"expected_revision":0,"day":1,"command":"morning.start","data":{"route":"shore","appointments":[]}}
            self.assertEqual(post("/v4/command",{**envelope,"day":True})[0],400)
            self.assertEqual(post("/v4/command",{**envelope,"expected_revision":1})[0],409)
            self.assertEqual(post("/v4/command",envelope)[0],200)
            revision=game.session.sim.revision
            self.assertEqual(post("/v4/command",envelope)[0],200)
            self.assertEqual(game.session.sim.revision,revision)
            self.assertEqual(post("/v4/command",{**envelope,"data":{"route":"deep","appointments":[]}})[0],409)
            self.assertEqual(post("/input",{"move":[1,0]},epoch=game.run_id-1)[0],409)
            self.assertEqual(post("/input",{"move":[1,0]},client="two")[0],409)
        finally:
            server.httpd.shutdown();server.httpd.server_close();thread.join()


if __name__=="__main__":
    unittest.main()
