"""Read-only result text for live v4.1, outside the checkpoint/simulation."""


def appointment_results(summary):
    counts = dict.fromkeys(('on_time', 'late', 'missed', 'released', 'unknown'), 0)
    for appointment in summary.get('appointments', []):
        status = appointment['status']
        if status == 'served':
            timing = appointment.get('timing')
            counts[timing if timing in ('on_time', 'late') else 'unknown'] += 1
        elif status in ('missed', 'released'):
            counts[status] += 1
    return counts


def result_view(sim, story):
    summary = sim.summary()
    daily = appointment_results(summary)
    campaign = dict.fromkeys(daily, 0)
    # shop.finish already appends the final day. Avoid counting it twice.
    summaries = list(sim.history)
    if len(summaries) < sim.day:
        summaries.append(summary)
    for item in summaries:
        for key, value in appointment_results(item).items():
            campaign[key] += value
    final = sim.mode == 'day' and sim.day >= sim.days
    profit = summary['daily_net_business']
    balance = 'profit' if profit > 0 else 'loss' if profit < 0 else 'even'
    financial = story['review']['final' if final else 'daily'][balance]
    kind = ('missed' if daily['missed'] or daily['released'] else
            'late' if daily['late'] else 'unknown' if daily['unknown'] else
            'on_time' if daily['on_time'] else 'none')
    lines = [dict(speaker='Bà Tư', words=financial.format(amount=abs(profit))),
             dict(speaker='Chú Bảy', words=story['review']['appointments'][kind])]
    return {'daily': daily, 'campaign': campaign}, lines


def previous_result(summary, story):
    profit = summary['daily_net_business']
    kind = ('shortfall' if summary.get('daily_shortfall', 0) else
            'profit' if profit > 0 else 'loss' if profit < 0 else 'even')
    return dict(speaker='Út Vy', words=story['previous_result'][kind].format(amount=abs(profit)))
