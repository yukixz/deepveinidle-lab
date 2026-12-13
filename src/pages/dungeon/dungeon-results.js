import { dungeonFoeNames, tickMs } from '../../upstream.js';
import { escapeCharacterText as esc } from '../../components/character-build.js';
import { formatCardNumber, formatPercent } from '../../utils/number-format.js';

export function formatDungeonTime(ticks, language) {
  const duration = (ticks * tickMs) / 1000;
  if (duration < 60) return `${formatCardNumber(duration, language)} ${language === 'zh' ? '秒' : 's'}`;
  const seconds = Math.round(duration);
  const minutes = Math.floor(seconds / 60),
    remainder = seconds % 60;
  return language === 'zh' ? `${minutes}分${remainder}秒` : `${minutes} min ${remainder} s`;
}

export function dungeonObservationMarkup(observation, members, language, zone, tally) {
  const zh = language === 'zh',
    text = (cn, en) => (zh ? cn : en);
  const integer = (value) => value.toLocaleString(zh ? 'zh-CN' : 'en');
  const decimal = (value) => value.toLocaleString(zh ? 'zh-CN' : 'en', { maximumFractionDigits: 1 });
  const ratio = (part, total) => (total ? decimal(part / total) : '—');
  const stats = observation?.members ?? {};
  const fightTicks = observation?.fightTicks ?? 0;
  const fightSeconds = (fightTicks * tickMs) / 1000;
  const empty = text('暂无模拟结果', 'No simulation results yet');
  const consumption = (used, times) =>
    used === times ? integer(used) : `${integer(used)} (${integer(used - times)})`;

  function table(title, headers, rows, emptyMessage = empty) {
    const body = rows.length
      ? rows
          .map(
            ([label, ...cells]) =>
              `<tr><th scope="row">${label}</th>${cells.map((cell) => `<td>${cell}</td>`).join('')}</tr>`,
          )
          .join('')
      : `<tr><td class="empty-results" colspan="${headers.length}">${emptyMessage}</td></tr>`;
    return `<div class="table-scroll"><table class="dungeon-observation-table" aria-label="${title}">
   <thead><tr>${headers.map((label) => `<th scope="col">${label}</th>`).join('')}</tr></thead>
   <tbody>${body}</tbody>
  </table></div>`;
  }

  const fighterRows = members.flatMap(({ label, role }, index) => {
    if (role === 'camp' || !stats[index + 1]) return [];
    const { dealt, taken, meals, foodUsed, supplyTriggers, supplyUsed } = stats[index + 1];
    return [
      [
        esc(label),
        ratio(dealt, fightSeconds),
        integer(dealt),
        integer(taken),
        consumption(foodUsed, meals),
        consumption(supplyUsed, supplyTriggers),
      ],
    ];
  });
  const campRows = members.flatMap(({ label, role, path, route }, index) => {
    if (role !== 'camp' || !stats[index + 1]) return [];
    const { rolls, effective, foodGiven, activeTicks } = stats[index + 1];
    const effectiveCount = rolls
      ? `${integer(effective)} (${formatPercent(effective / rolls, language)})`
      : integer(effective);
    const coverage =
      path === 'alchemist' || !fightTicks
        ? '—'
        : `${decimal((activeTicks * tickMs) / 1000)} ${text('秒', 's')} (${formatPercent(activeTicks / fightTicks, language)})`;
    return [[esc(label), esc(route), integer(rolls), effectiveCount, coverage, integer(foodGiven)]];
  });
  const reasons = {
    allFightersDown: text('战斗成员全倒', 'All fighters down'),
    fightTimeout: text('单场战斗超时', 'Fight timed out'),
    simulationLimit: text('达到模拟上限', 'Simulation limit reached'),
  };
  const fighters = members.flatMap(({ label, role }, index) =>
    role === 'camp' ? [] : [{ label, id: index + 1 }],
  );
  const failedRows = [...(observation?.failures ?? [])]
    .sort((a, b) => b.count - a.count || a.level - b.level)
    .map((failure) => {
      const { reason, level, foe, count, firstDownCounts } = failure;
      const firstDown = fighters
        .map(({ label, id }) => `${esc(label)}${text('：', ': ')}${integer(firstDownCounts[id] ?? 0)}`)
        .join('<br>');
      const foeName = foe ? (zh ? (dungeonFoeNames[foe] ?? foe) : foe) : '—';
      return [reasons[reason], integer(count), integer(level), esc(foeName), firstDown];
    });

  const fighterTitle = text('战斗贡献', 'Fighter contributions');
  const campTitle = text('后勤贡献', 'Skiller contributions');
  const failureTitle = text('失败原因', 'Failure reasons');
  const timeTitle = text('分层耗时', 'Time by floor');
  const levels = zone ? Array.from({ length: zone.last - zone.first + 1 }, (_, i) => zone.first + i) : [];
  const ticks = observation?.levelTicks;
  const timeRows =
    tally?.cleared && ticks?.length
      ? [
          [
            text('平均通关时间', 'Average clear time'),
            ...ticks.map((value) => formatDungeonTime(value / tally.cleared, language)),
          ],
          [
            text('耗时占比', 'Share of time'),
            ...ticks.map((value) => formatPercent(value / tally.clearTicks, language)),
          ],
        ]
      : [];
  return `<div class="dungeon-observation">
  <h3>${fighterTitle}</h3>
  ${table(
    fighterTitle,
    [
      text('角色', 'Character'),
      text('秒伤', 'DPS'),
      text('总伤害', 'Damage dealt'),
      text('承受伤害', 'Damage taken'),
      text('食物消耗', 'Food used'),
      text('补给消耗', 'Supplies used'),
    ],
    fighterRows,
  )}
  <h3>${campTitle}</h3>
  ${table(
    campTitle,
    [
      text('角色', 'Character'),
      text('后勤路线', 'Camp path'),
      text('产出次数', 'Rolls'),
      text('有效次数', 'Effective'),
      text('加成生效时间', 'Buff uptime'),
      text('转交食物', 'Food given'),
    ],
    campRows,
  )}
  ${observation && members.some(({ path }) => path === 'alchemist') ? `<p class="micro">${text('炼金师的有效次数按实际提高队友加成品质的次数统计。', 'Alchemist effectiveness counts increases in another skiller’s boost rarity.')}</p>` : ''}
  <h3>${failureTitle}</h3>
  ${table(
    failureTitle,
    [
      text('原因', 'Reason'),
      text('次数', 'Runs'),
      text('层数', 'Level'),
      text('交战怪物', 'Foe'),
      text('最先倒下次数', 'First down count'),
    ],
    failedRows,
    observation ? text('暂无失败记录', 'No failures recorded') : empty,
  )}
  <h3>${timeTitle}</h3>
  ${table(timeTitle, [text('层数', 'Floor'), ...levels], timeRows, tally?.runs && !tally.cleared ? text('未通关', 'No clears') : empty)}
 </div>`;
}
