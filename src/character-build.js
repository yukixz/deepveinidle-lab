import {compactRarity} from './character-bonus-fields.js';
import {foodThresholds} from './model.js';

export const escapeCharacterText=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const characterRarities=language=>language==='zh'?['普通','罕见','稀有','史诗','传说']:['Normal','Uncommon','Rare','Epic','Legendary'];

export function characterOptions(choices,value){
 return choices.map(([id,label])=>`<option value="${escapeCharacterText(id)}" ${String(id)===String(value)?'selected':''}>${escapeCharacterText(label)}</option>`).join('');
}

export function characterGroup(id,label,content,open=true){
 return `<details class="config-detail" id="${id}" ${open?'open':''}><summary>${escapeCharacterText(label)}</summary>${content}</details>`;
}

export function characterSkills(label,entries,{work=false}={}){
 return `<div class="character-levels"><div class="presets ${work?'gather-skills ':''}character-skills" role="group" aria-label="${escapeCharacterText(label)}">
 ${entries.map(({button,field})=>`<div class="character-skill">${button}${field}</div>`).join('')}
 </div></div>`;
}

export function characterLoadout(skills,equipment,groups){
 return `${skills}<div class="character-loadout">${equipment}<div class="character-groups">${groups}</div></div>`;
}

export function characterFoodThreshold(language,attribute,value,disabled=false,label){
 const zh=language==='zh';
 label??=zh?'自动进食阈值 (%)':'Auto-eat threshold (%)';
 const [min,next]=foodThresholds,max=foodThresholds.at(-1),step=next-min;
 const hint=zh?`${min}%–${max}%，每 ${step} 个百分点一档`:`${min}%–${max}% in steps of ${step} percentage points`;
 return `<label class="potion"><span>${escapeCharacterText(label)}</span>
 <input class="food-threshold" type="number" inputmode="numeric" required min="${min}" max="${max}" step="${step}"
  ${attribute} value="${value}" title="${hint}" ${disabled?'disabled':''}></label>`;
}

export function characterGearRow({language,attribute,slot,label,value,choices,selectionTitle,maxPlus,canEnhance,hasRarity,note,relicLimit=0}){
 const {id,tier,plus,relics}=value, field=part=>`${attribute}="gear.${slot}.${part}"`,zh=language==='zh',esc=escapeCharacterText;
 const tiers=characterRarities(language).map((rarity,index)=>[index,rarity]);
 return `<div class="gear-row"><label class="gear-name"><span>${esc(label)}</span>
 <select title="${esc(selectionTitle)}" ${field('id')} aria-label="${esc(label)}">${characterOptions(choices,id)}</select></label>
 <div class="gear-mods"><select ${field('tier')} aria-label="${esc(label+' '+(zh?'稀有度':'Rarity'))}" ${!id||!hasRarity?'disabled':''}>${characterOptions(tiers,tier)}</select>
 ${compactRarity(tier,language)}<label class="enhance"><span>+</span><input type="number" min="0" max="${maxPlus}" step="1" ${field('plus')} value="${plus}" aria-label="${esc(label+' '+(zh?'强化':'Enhance'))}" ${!id||!canEnhance?'disabled':''}></label></div>
 ${relicLimit?`<label class="gear-relic-progress"><span>${zh?'已投入遗物':'Relics invested'}</span><input type="number" min="1" max="${relicLimit}" step="1" ${field('relics')} value="${relics??0}"></label>`:''}
 <small class="gear-stats">${esc(note)}</small></div>`;
}
