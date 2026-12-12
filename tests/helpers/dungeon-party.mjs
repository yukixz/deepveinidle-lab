import * as game from '../../src/upstream.js';

export function dungeonPartyFixture() {
  const player = game.createPlayer(11, 'Own fighter', 0, 0, 100);
  player.skills.melee = game.levelXp(70);
  player.perks.meals = 2;
  player.depths.gearSet = 0;
  player.depths.dust = 'sunder';
  player.gearSets = [{ name: 'Dungeon', items: { weapon: game.encode(game.withRarity(110, 2), 4) } }];
  player.masteryDepths = { hp: 8 };
  player.brews.warrior = 101;
  player.brewTier.warrior = 2;
  player.bank = {};
  const supply = game.dungeonSupplyItem({ depths: { gearSet: null }, equipment: { weapon: 110 } }, 1);
  const group = {
    code: 'test-party-code',
    level: 1,
    futureField: { nested: [1, 2] },
    members: [
      { id: 15, name: '铁匠', role: 'camp', path: 'smith', picks: { food: null } },
      {
        id: 11,
        role: 'front',
        picks: {
          food: game.withRarity(64, 2),
          eatAt: 0.75,
          supply: game.withRarity(supply, 3),
          dust: 'sunder',
        },
      },
      { id: 12, name: '<远程 & 盟友>', role: 'back', picks: { food: null, set: { weapon: 110 } } },
      {
        id: 14,
        name: 'VeryLongCharacterNameForNarrowView',
        role: 'camp',
        path: 'quartermaster',
        picks: { food: 64 },
      },
      { id: 13, role: 'back', picks: { food: 64, eatAt: 0.25 } },
    ],
  };
  const cards = [
    {
      id: 13,
      card: {
        name: '队友三',
        levels: [40, 30, 20, 40, 50],
        gear: { weapon: 110 },
        brews: [{ kind: 'haste', item: game.withRarity(227, 2), left: 1 }],
        lifts: { house: { post: 5 }, pockets: 2 },
      },
    },
    {
      id: 15,
      card: {
        camp: { gather: 80, make: 90, every: 50, lift: 1 },
        gear: {},
        lifts: { house: { altar: 37, shrine: 0 }, masteries: { craft: 0 }, pockets: 0 },
      },
    },
    {
      id: 12,
      card: { levels: [60, 31, 21, 41, 51], gear: { weapon: 0 }, futureField: { unknown: ['retained'] } },
    },
    { id: 14, card: { camp: { gather: 65, make: 75, every: 60, lift: 1 }, gear: { pan: 360 } } },
  ];
  const envelope = { value: group, receivedAt: 1, tick: 100 };
  return {
    version: 1,
    session: 'test-connection',
    source: 'https://deepveinidle.com',
    player,
    group: envelope,
    groupAtCards: structuredClone(envelope),
    cards: { value: cards, receivedAt: 2, tick: 101 },
  };
}
