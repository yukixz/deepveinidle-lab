export const pages=['combat','gather','craft','boss-feed','enhance','mastery','forecast','debug','dungeon','usage'];

export function sectionForPath(pathname){
 const section=pathname.slice(1).replace(/\/$/,'');
 if(section==='combat'&&pathname!=='/combat')return null;
 return pages.includes(section)?section:null;
}
