import { formatYuan } from '../../utils/number-format.js';
import { appreciationImage } from '../../core/images.js';
import { escapeHtml } from '../../utils/html.js';

const cup =
  '<path d="M5 8h14l-2 13H7L5 8Zm-1 0h16M6 5h12M13 5l2-3h4"/><circle cx="10" cy="16" r=".7"/><circle cx="14" cy="14" r=".7"/><circle cx="14" cy="18" r=".7"/>';
const trophy =
  '<path d="M7 3h10v5a5 5 0 0 1-10 0V3Zm0 2H3v2a5 5 0 0 0 5 5m9-7h4v2a5 5 0 0 1-5 5m-4 1v5m-4 3h8l-1-3H9Z"/>';
const icon = (path) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;

function medalForRank(rank) {
  if (rank === 1) return 'gold';
  if (rank <= 5) return 'silver';
  if (rank <= 10) return 'bronze';
  return '';
}

export function mountSupport(host, language) {
  const t = (zh, en) => (language === 'zh' ? zh : en);
  const retry = t('重试', 'Retry');
  host.innerHTML = `<header class="support-hero">
 <span class="support-tag">${icon(cup)} ${t('支持实验室', 'Support the lab')}</span>
 <h1 id="support-page-title">${t('每一次模拟，都是探索。', 'Every simulation is a discovery.')}<br><span>${t('每一份支持，都让探索继续。', 'Your support keeps us exploring.')}</span></h1>
 <p>${t('如果实验室帮你省下了配装和试错的时间，欢迎请 Alice 喝杯奶茶。', 'If the lab saved you time testing builds, you can treat Alice to a milk tea.')}</p></header>
 <div class="support-grid">
 <section class="panel support-card">
 <h2>${icon(cup)}${t('微信扫码打赏', 'Scan with WeChat')}</h2>
 <p>${t('金额随意，心意最重要。', 'Any amount is appreciated.')}</p>
 <img class="support-code" width="709" height="759" alt="${t('微信赞赏码', 'WeChat tip code')}">
 <button id="support-image-retry" hidden>${t('赞赏码加载失败', 'Code unavailable')} · ${retry}</button>
 <a class="support-download" href="${appreciationImage}" download="alice-wechat.jpg">↓ ${t('保存赞赏码图片', 'Save tip code')}</a>
 <div class="support-note"><strong>✦ ${t('想登上排行榜？', 'Want to join the leaderboard?')}</strong>
 <p>${t('打赏时请备注希望公开的游戏昵称。核对后，我们会展示昵称和累计打赏金额。', 'Leave your public in-game name in the payment note. Once verified, your name and total will appear here.')}</p>
 <p>${t('未备注昵称视为匿名支持，不公开展示。', 'Leave the note blank to stay anonymous.')}</p></div>
 </section>
 <section class="panel support-card"><h2>${icon(trophy)}${t('打赏排行榜', 'Supporters')}<small>${t('累计榜', 'All time')}</small></h2>
 <p>${t('感谢每一位为实验室提供动力的冒险者。', 'Thank you to every adventurer who keeps the lab running.')}</p>
 <p role="status"></p><ol class="support-ranks"></ol>
 <button id="support-more" hidden>${t('查看更多', 'Show more')}</button>
 <button id="support-retry" hidden>${retry}</button></section>
 </div><p class="support-thanks">${t('感谢每一位支持者，也感谢匿名的朋友。实验室的全部功能都将保持免费开放。', 'Thank you to everyone, including our anonymous supporters. All tools will remain free.')}</p>`;
  const find = (s) => host.querySelector(s);
  const image = find('img'),
    imageRetry = find('#support-image-retry');
  image.onerror = () => {
    image.hidden = true;
    imageRetry.hidden = false;
  };
  image.onload = () => {
    image.hidden = false;
    imageRetry.hidden = true;
  };
  imageRetry.onclick = () => {
    image.src = appreciationImage;
  };
  image.src = appreciationImage;
  const list = find('ol'),
    status = find('[role=status]'),
    more = find('#support-more'),
    again = find('#support-retry');
  async function load() {
    again.hidden = true;
    status.textContent = t('正在加载排行榜…', 'Loading supporters…');
    try {
      const response = await fetch('/api/support', { signal: AbortSignal.timeout(12000) });
      if (!response.ok) throw Error();
      const { rows } = await response.json();
      if (
        !Array.isArray(rows) ||
        !rows.every(
          (row) => typeof row.nickname === 'string' && Number.isSafeInteger(row.cents) && row.cents > 0,
        )
      )
        throw Error();
      status.textContent = rows.length
        ? ''
        : t('暂无公开记录，感谢你的支持。', 'No public contributions yet. Thank you for your support.');
      let rank = 0;
      function append() {
        const n = list.children.length;
        list.insertAdjacentHTML(
          'beforeend',
          rows
            .slice(n, n + 10)
            .map(({ nickname, cents }, i) => {
              const index = n + i;
              if (rows[index - 1]?.cents !== cents) rank = index + 1;
              return `<li value="${rank}" data-medal="${medalForRank(rank)}"><span>${rank}</span><b>${escapeHtml(nickname)}</b><strong>${formatYuan(cents)}</strong></li>`;
            })
            .join(''),
        );
        more.hidden = list.children.length >= rows.length;
      }
      more.onclick = append;
      append();
    } catch {
      status.textContent = t('排行榜暂时无法加载。', 'Leaderboard unavailable.');
      again.hidden = false;
    }
  }
  again.onclick = load;
  void load();
}
