// Keep the server's recovery decision and full message. The live HUD is an
// entry point to the details, never a second way to submit a recovery command.
import {renderSaveStatus, saveStatusView} from './v4-save-status.js';

function write(node, text) {
  if (node.textContent !== text) node.textContent = text;
}

function shortLabel(view) {
  if (!view.checkpoint) return 'Chưa có mốc lưu';
  if (typeof view.checkpoint === 'string') return view.checkpoint;
  const {day, phase, finished} = view.checkpoint;
  const where = {gather:'Trên sông', quan:'Ở quán', shop:'Cuối ngày'};
  return 'Ngày ' + day + ' · ' + (finished ? 'Đã kết thúc' : where[phase] || phase);
}

function summary(view) {
  if (view.kind === 'profile_blocked') return 'Hồ sơ đang được bảo vệ. Vào Tùy chọn để xem cách xử lý.';
  if (view.kind === 'recovered') return 'Đã khôi phục bản dự phòng.';
  if (!view.warning) return 'Đã lưu';
  const byContext = {
    initial: 'Chưa lưu được ngày đầu. Thử lại bằng nút Xuống sông.',
    autosave: view.can_resume ? 'Chưa lưu. Thoát lúc này sẽ mất tiến độ sau mốc lưu.' : 'Chưa lưu. Thoát lúc này sẽ mất tiến độ.',
    restart: 'Chưa lưu được. Ngày mới chưa bắt đầu.',
  };
  return byContext[view.context] || 'Chưa lưu được lựa chọn. Hãy thử lại.';
}

export function updateLiveSave(root, snap) {
  const view = saveStatusView(snap);
  const visible = !!view && view.kind !== 'ok' && !snap.depth_v4?.gate && !snap.finished;
  if (!visible) {
    if (root.contains(document.activeElement)) document.getElementById('pause').focus({preventScroll:true});
    if (root.hidden || root.classList.contains('leaving')) return;
    const finish = () => {
      root.hidden = true;
      root.classList.remove('leaving');
      root.inert = false;
      root._hideSave = null;
    };
    if (snap.depth_v4?.gate || snap.finished || document.body.classList.contains('reduced-motion') ||
        matchMedia('(prefers-reduced-motion:reduce)').matches) finish();
    else {
      root.inert = true;
      root.classList.add('leaving');
      root._hideSave = setTimeout(finish, 150);
    }
    return;
  }
  if (root._hideSave) {
    clearTimeout(root._hideSave);
    root._hideSave = null;
    root.classList.remove('leaving');
    root.inert = false;
  }
  const title = view.kind === 'profile_blocked' ? 'Khóa lưu' : view.warning ? 'Chưa lưu' : 'Đã khôi phục';
  const message = root.querySelector('p'), button = root.querySelector('button');
  root.dataset.kind = view.kind;
  root.classList.toggle('warning', view.warning);
  message.setAttribute('role', view.warning ? 'alert' : 'status');
  write(message, [view.message, view.label].filter(Boolean).join(' '));
  write(button.querySelector('strong'), title);
  write(button.querySelector('small'), view.checkpoint?.day ? 'Mốc ngày ' + view.checkpoint.day : 'Chi tiết');
  button.setAttribute('aria-label', title + '. Xem tiến độ và mốc lưu');
  button.title = message.textContent;
  root.hidden = false;
}

// On decision screens, use the short in-context explanation. The original
// server message remains available in the alert and in the settings dialog.
export function updateSheetSave(root, snap, recover, kind, always) {
  const signature = JSON.stringify([snap.save_status,kind,always]);
  if (root._saveKey === signature) return;
  root._saveKey = signature;
  renderSaveStatus(root, snap, recover, {always});
  if (root.hidden) return;
  const view = saveStatusView(snap);
  const [message, label, button] = root.children;
  button.hidden = kind === 'confirm' || !view.can_resume;
  write(button, 'Về mốc lưu');
  button.title = 'Xem lại mốc và xác nhận trước khi quay về';
  if (kind === 'settings' || kind === 'save' || kind === 'confirm') {
    if (view.checkpoint && typeof view.checkpoint !== 'string') {
      write(label, shortLabel(view).replace(/^Ngày /, 'Mốc lưu ngày '));
    }
    const hint = root.querySelector('small');
    hint.hidden = kind === 'confirm' || !view.can_resume;
    if (view.can_resume) write(hint, 'Bạn sẽ được hỏi trước khi quay về mốc này.');
    return;
  }
  root.classList.add('save-brief');
  let line = root.querySelector('.save-line');
  if (!line) {
    line = document.createElement('div');
    line.className = 'save-line';
    line.setAttribute('aria-hidden','true');
    line.append(document.createElement('strong'), document.createElement('span'));
    message.classList.add('sr-only');
    label.classList.add('sr-only');
    root.querySelector('small').classList.add('sr-only');
    root.append(line);
  }
  write(line.firstChild, summary(view));
  write(line.lastChild, shortLabel(view));
  line.title = [view.message, view.label].filter(Boolean).join(' ');
}
