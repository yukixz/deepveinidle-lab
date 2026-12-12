import { startWorkerTask } from '../../core/worker-task.js';
import { escapeHtml as esc } from '../../utils/html.js';
import { selectedEnemies } from '../../shared/combat/enemy-selection.js';
import { simulationHotMarkup } from '../../shared/combat/combat-hot.js';
import { randomSimulationSeed } from '../../utils/simulation-seed.js';

export function createCombatSimulation(readPage, renderResults, t, $) {
  let simulationSignature = '',
    simulationWorker = null,
    simulationTimer = null,
    simulationError = false,
    hourly = new Map(),
    simulationNow = null,
    simulationSeed = null;
  function stopSimulation() {
    clearTimeout(simulationTimer);
    simulationTimer = null;
    simulationWorker?.terminate();
    simulationWorker = null;
  }
  function scheduleSimulation(force = false) {
    const { state, activeSection, language } = readPage();
    const signature = JSON.stringify({
      ...state,
      upgradeXp: undefined,
      manual: { ...state.manual, vendorValues: undefined, valuationMode: undefined },
    });
    if (force || signature !== simulationSignature) {
      stopSimulation();
      simulationSignature = signature;
      hourly = new Map();
      simulationError = false;
      simulationNow = null;
      simulationSeed = null;
    }
    if (activeSection !== 'combat') return;
    simulationNow ??= Date.now();
    const monsters = selectedEnemies(state.manual.enemySelection).monsters;
    if (
      simulationTimer === null &&
      simulationWorker === null &&
      !simulationError &&
      hourly.size < monsters.length
    ) {
      simulationTimer = setTimeout(() => {
        simulationTimer = null;
        try {
          simulationSeed ??= randomSimulationSeed();
          const simulationState = JSON.parse(signature);
          simulationWorker = startWorkerTask(
            new URL('./simulation-worker.js', import.meta.url),
            {
              state: simulationState,
              enemySelection: simulationState.manual.enemySelection,
              now: simulationNow,
              seed: simulationSeed,
              completedEnemies: [...hourly.keys()],
            },
            (data) => {
              if (data.error) simulationError = data.error;
              if (data.result) hourly.set(data.result.key, data.result);
              if (data.done || data.error) stopSimulation();
              renderResults();
            },
            () => {
              simulationError = true;
              stopSimulation();
              renderResults();
            },
          );
        } catch (error) {
          simulationError = String(error?.message ?? error);
          stopSimulation();
          renderResults();
        }
      }, 180);
    }
    const hotPanel = $('#combat-hot-schedule');
    if (hotPanel) {
      try {
        hotPanel.innerHTML =
          state.manual.hotSetting === 'current'
            ? simulationHotMarkup(
                simulationNow,
                state.manual.simulationHours,
                language,
                esc,
                'combat',
                undefined,
                state.gear.earring,
              )
            : state.manual.hotSetting === 'game'
              ? '<p class="micro">' +
                (language === 'zh'
                  ? '沿用游戏内置预测的热门加成规则。'
                  : 'Uses the hot bonus rules of the in-game predictor.') +
                '</p>'
              : '';
      } catch (error) {
        hotPanel.textContent =
          (language === 'zh' ? '预测失败：' : 'Forecast failed: ') +
          (error.message === 'invalidTime'
            ? language === 'zh'
              ? '设备时间无效或早于游戏时间纪元。'
              : 'Invalid device time or time before the game epoch.'
            : String(error.message || error));
      }
    }
    const status = $('#simulation-status');
    if (status) {
      status.hidden = !simulationError && hourly.size === monsters.length;
      status.textContent = status.hidden
        ? ''
        : simulationError
          ? t('simulationError') + ' · ' + simulationError
          : t('simulating') +
            ' · ' +
            hourly.size +
            '/' +
            monsters.length +
            ' · ' +
            state.manual.simulationHours +
            'h · ' +
            (language === 'zh' ? '自动选择仓库 · 食物充足' : 'Automatic depot · plentiful food') +
            ' · ' +
            (state.manual.hotSetting === 'current'
              ? language === 'zh'
                ? '按当前时间'
                : 'Current-time hot bonuses'
              : state.manual.hotSetting === 'game'
                ? language === 'zh'
                  ? '沿用游戏设置'
                  : 'Game hot settings'
                : language === 'zh'
                  ? '不计入热门'
                  : 'Hot bonuses excluded');
    }
  }
  return { scheduleSimulation, stopSimulation, results: () => ({ hourly, simulationError }) };
}
