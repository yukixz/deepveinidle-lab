import {sectionLabel} from './routes.js';

const titles = {
 combat: ['战斗', 'Character stats'],
 gather: ['采集', 'Gathering stats'],
 craft: ['制造', 'Crafting stats'],
 enhance: ['强化测算', 'Enhancement calculator'],
 mastery: ['精通计算', 'Mastery calculator'],
 'boss-feed': ['技能首领投喂', 'Skilling boss feeding'],
 forecast: ['热门加成', 'Hot bonuses'],
};

export function pageHeading(page, language, aside = '') {
 const eyebrow = page === 'usage' ? 'USAGE' : sectionLabel(page, 'en').toUpperCase();
 const title = titles[page]?.[language === 'zh' ? 0 : 1] ?? sectionLabel(page, language);
 return `<header class="result-heading page-heading">
  <div><span class="eyebrow" lang="en">${eyebrow}</span><h1 id="${page}-page-title">${title}</h1></div>
  ${aside}
 </header>`;
}
