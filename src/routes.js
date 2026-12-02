export const pages=['combat','gather','craft','boss-feed','enhance','mastery','forecast','debug','dungeon','usage'];

const labels = {
 combat: ['战斗', 'Combat'],
 gather: ['采集', 'Gather'],
 craft: ['制造', 'Crafting'],
 enhance: ['强化', 'Enhance'],
 mastery: ['精通', 'Mastery'],
 dungeon: ['地牢', 'Dungeon'],
 'boss-feed': ['技能首领', 'Skilling Bosses'],
 forecast: ['预报', 'Forecast'],
 debug: ['调试', 'Debug'],
 usage: ['使用统计', 'Usage statistics'],
};

export function sectionLabel(page, language) {
 const [zh, en] = labels[page];
 return language === 'zh' ? zh : en;
}

export function sectionForPath(pathname){
 const section=pathname.slice(1).replace(/\/$/,'');
 if(section==='combat'&&pathname!=='/combat')return null;
 return pages.includes(section)?section:null;
}
