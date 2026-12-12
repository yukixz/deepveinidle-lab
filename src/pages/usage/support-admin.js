import { formatYuan } from '../../utils/number-format.js';
import { escapeHtml as esc } from '../../utils/html.js';
function localTime(ms) {
  const date = new Date(ms);
  return new Date(ms - date.getTimezoneOffset() * 60000).toISOString().slice(0, 19);
}

export function mountSupportAdmin(host, language, token, unauthorized) {
  const t = (zh, en) => (language === 'zh' ? zh : en);
  const anonymous = t('匿名', 'Anonymous'),
    save = t('保存', 'Save'),
    cancel = t('取消', 'Cancel');
  host.innerHTML = `<p role="status"></p><button id="tips-refresh">${t('刷新记录', 'Refresh records')}</button><div id="tips-body"></div>`;
  const status = host.querySelector('[role=status]'),
    body = host.querySelector('#tips-body'),
    refresh = host.querySelector('#tips-refresh');
  let busy = false;
  async function request(method, payload) {
    const response = await fetch('/api/admin/support', {
      method,
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      cache: 'no-store',
      credentials: 'omit',
      redirect: 'error',
      signal: AbortSignal.timeout(15000),
    });
    if (response.status === 401 && body.isConnected) unauthorized();
    if (!response.ok) throw Error(String(response.status));
    return response;
  }
  async function run(method = 'GET', payload) {
    if (busy || !body.isConnected) return;
    busy = true;
    body.inert = true;
    refresh.disabled = true;
    status.textContent = t('正在处理…', 'Working…');
    let saved = false;
    try {
      if (method !== 'GET') {
        await request(method, payload);
        if (!body.isConnected) return;
        saved = true;
        body.replaceChildren();
      }
      const { rows } = await (await request('GET')).json();
      if (!body.isConnected) return;
      render(rows);
      status.textContent = saved
        ? t('已保存。公开榜最多延迟 5 分钟更新。', 'Saved. Public totals may take five minutes to update.')
        : '';
    } catch (error) {
      status.textContent = saved
        ? t('已保存，刷新记录失败。请重新加载。', 'Saved. Refresh failed. Reload the records.')
        : method === 'GET'
          ? t('无法读取记录，请重试。', 'Could not load records. Please retry.')
          : error.message === '400'
            ? t('请检查昵称、金额及时间。', 'Check the name, amount and time.')
            : t(
                '无法确认结果，请先刷新核对记录，避免重复录入。',
                'Result unknown. Refresh and check the records before retrying.',
              );
    } finally {
      busy = false;
      body.inert = false;
      refresh.disabled = false;
    }
  }
  function render(rows) {
    const groups = new Map(),
      total = rows.reduce((sum, row) => {
        if (row.supporterId) groups.set(row.supporterId, row.nickname);
        return sum + row.cents;
      }, 0);
    const label = (id) => groups.get(id) + ' · ' + id.slice(0, 8);
    const options = [...groups.keys()]
      .map((id) => `<option value="${esc(id)}">${esc(label(id))}</option>`)
      .join('');
    const amount = t('金额（元）', 'Amount (CNY)'),
      time = t('打赏时间', 'Local time'),
      nickname = t('游戏昵称', 'In-game name');
    const edit = t('编辑', 'Edit'),
      remove = t('删除', 'Delete');
    body.innerHTML = `<div class="usage-periods">${[
      [t('累计打赏', 'Total'), formatYuan(total)],
      [t('公开支持人数', 'Public supporters'), groups.size],
      [t('打赏次数', 'Tips'), rows.length],
    ]
      .map(
        ([name, value]) =>
          `<section class="panel usage-period"><h2>${name}</h2><strong>${value}</strong></section>`,
      )
      .join('')}</div>
 <form class="panel tips-form" id="tip-editor">
 <h2></h2>
 <label>${amount}<input name="amount" type="number" step="0.01" min="0.01" max="9999999.99" required></label>
 <label>${time}<input name="time" type="datetime-local" step="1" required></label>
 <label class="tips-check"><input name="publish" type="checkbox">${t('已获同意，公开昵称和金额', 'Consent to publish name and amount')}</label>
 <label hidden>${t('支持者', 'Supporter')}<select name="group"><option value="">${t('新增支持者', 'New supporter')}</option>${options}</select></label>
 <label hidden>${nickname}<input maxlength="48" name="nickname"></label>
 <div><button>${save}</button> <button type="reset">${cancel}</button></div>
 </form>
 ${
   groups.size
     ? `<details class="panel tips-groups"><summary>${t('支持者改名与合并', 'Rename or merge supporters')}</summary>
 <form class="tips-form"><label>${t('原支持者', 'Source supporter')}<select name="source" required><option value="">—</option>${options}</select></label>
 <label>${t('合并至', 'Merge into')}<select name="target"><option value="">${t('仅改名', 'Rename only')}</option>${options}</select></label>
 <label>${t('新昵称', 'New name')}<input name="nickname" maxlength="48" required></label><button>${t('确认变更', 'Apply change')}</button></form></details>`
     : ''
 }
 <h2>${t('打赏明细', 'Contributions')}</h2>
 <div class="tips-list">${rows.map((row) => `<div class="panel tip-row"><span>${row.supporterId ? esc(label(row.supporterId)) : anonymous}<small>${localTime(row.at).replace('T', ' ')}</small></span><strong>${formatYuan(row.cents)}</strong><div><button data-edit="${row.id}">${edit}</button> <button data-remove="${row.id}">${remove}</button></div></div>`).join('') || t('暂无记录', 'No records yet')}</div>`;
    const editor = body.querySelector('#tip-editor'),
      { amount: price, time: date, publish, group, nickname: input } = editor.elements;
    let editing;
    function fields() {
      group.parentElement.hidden = !publish.checked;
      input.required = publish.checked && !group.value;
      input.parentElement.hidden = !input.required;
    }
    function start(row) {
      editing = row;
      editor.querySelector('h2').textContent = row
        ? t('编辑打赏', 'Edit tip') + ' #' + row.id
        : t('新增打赏', 'Add a tip');
      price.value = row ? (row.cents / 100).toFixed(2) : '';
      date.value = localTime(row?.at ?? Date.now());
      publish.checked = Boolean(row?.supporterId);
      group.value = row?.supporterId ?? '';
      input.value = '';
      fields();
    }
    start();
    publish.onchange = group.onchange = fields;
    editor.onreset = (e) => {
      e.preventDefault();
      start();
    };
    editor.onsubmit = (e) => {
      e.preventDefault();
      const at =
        editing && date.value === localTime(editing.at) ? editing.at : new Date(date.value).getTime();
      void run(editing ? 'PATCH' : 'POST', {
        id: editing?.id,
        cents: Math.round(price.valueAsNumber * 100),
        at,
        isPublic: publish.checked,
        supporterId: publish.checked ? group.value : null,
        nickname: publish.checked && !group.value ? input.value.trim() : null,
      });
    };
    body.querySelector('.tips-list').onclick = (e) => {
      const button = e.target.closest('button');
      if (!button) return;
      const row = rows.find((r) => r.id === Number(button.dataset.edit || button.dataset.remove));
      if (button.dataset.edit) {
        start(row);
        price.focus();
        return;
      }
      if (
        confirm(
          t('确认删除这笔打赏？', 'Delete this contribution?') +
            ' #' +
            row.id +
            ' · ' +
            formatYuan(row.cents),
        )
      )
        void run('DELETE', { id: row.id });
    };
    const manage = body.querySelector('.tips-groups form');
    if (!manage) return;
    const { source, target, nickname: newName } = manage.elements;
    target.onchange = () => {
      newName.disabled = Boolean(target.value);
      newName.parentElement.hidden = newName.disabled;
    };
    manage.onsubmit = (e) => {
      e.preventDefault();
      if (source.value === target.value) {
        status.textContent = t('请选择不同的支持者。', 'Choose different supporters.');
        return;
      }
      const message = target.value
        ? t('合并全部记录，无法自动撤销。', 'Merge all records? This cannot be undone automatically.')
        : t('修改全部记录的公开昵称？', 'Rename this supporter on all records?');
      if (
        confirm(
          message +
            '\n' +
            label(source.value) +
            ' → ' +
            (target.value ? label(target.value) : newName.value.trim()),
        )
      )
        void run('PATCH', {
          action: target.value ? 'merge' : 'rename',
          supporterId: source.value,
          target: target.value,
          nickname: newName.value.trim(),
        });
    };
  }
  refresh.onclick = () => void run();
  void run();
}
