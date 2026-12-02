'use strict';
// All game types shown in the lobby. Stage 1 makes Teen Patti, Ludo and Rummy playable.
const { TeenPatti } = require('./teenpatti');
const { Ludo } = require('./ludo');
const { Rummy } = require('./rummy');

const ENGINES = {
  teenpatti: { name: 'Teen Patti', Engine: TeenPatti, minPlayers: 2, maxPlayers: 5, usesCoins: true },
  ludo: { name: 'Ludo', Engine: Ludo, minPlayers: 2, maxPlayers: 4, usesCoins: false },
  rummy: { name: 'Rummy', Engine: Rummy, minPlayers: 2, maxPlayers: 6, usesCoins: false }
};

const CATEGORIES = [
  { name: 'Card games', color: '#2F6FDE', games: [['teenpatti', 'TP', 'Teen Patti'], ['rummy', 'RM', 'Rummy'], ['poker', 'PK', 'Poker'], ['callbreak', 'CB', 'Call Break'], ['solitaire', 'SL', 'Solitaire'], ['blackjack', 'BJ', 'Blackjack']] },
  { name: 'Table games', color: '#7B3FD1', games: [['andarbahar', 'AB', 'Andar Bahar'], ['dragontiger', 'DT', 'Dragon vs Tiger'], ['roulette', 'RL', 'Roulette'], ['7updown', '7U', '7 Up Down']] },
  { name: 'Crash games', color: '#C2410C', games: [['skyrocket', 'SR', 'Sky Rocket'], ['jetrush', 'JR', 'Jet Rush'], ['paperplane', 'PP', 'Paper Plane'], ['spacecrash', 'SC', 'Space Crash']] },
  { name: 'Slots', color: '#B4235A', games: [['junglegold', 'JG', 'Jungle Gold'], ['lucky777', '77', 'Lucky 777'], ['gemmine', 'GM', 'Gem Mine'], ['dragonreels', 'DR', 'Dragon Reels'], ['piratetreasure', 'PT', 'Pirate Treasure'], ['diamondrush', 'DM', 'Diamond Rush']] },
  { name: 'Fishing', color: '#0B7285', games: [['oceanhunter', 'OH', 'Ocean Hunter'], ['deepsea', 'DS', 'Deep Sea Catch'], ['crocshooter', 'CS', 'Croc Shooter'], ['goldenfish', 'GF', 'Golden Fish 3D']] },
  { name: 'Quick games', color: '#4D7C0F', games: [['mines', 'MN', 'Mines'], ['penalty', 'PS', 'Penalty Shootout'], ['horserace', 'HR', 'Horse Racing'], ['spinwheel', 'SW', 'Spin Wheel']] },
  { name: 'Board games', color: '#8A5A00', games: [['ludo', 'LD', 'Ludo'], ['snakes', 'SN', 'Snakes & Ladders'], ['chess', 'CH', 'Chess'], ['checkers', 'CK', 'Checkers'], ['carrom', 'CR', 'Carrom'], ['bingo', 'BG', 'Bingo']] },
  { name: 'Arcade', color: '#2B7A3E', games: [['fruitslicer', 'FS', 'Fruit Slicer'], ['bubblepop', 'BP', 'Bubble Pop'], ['subrunner', 'SB', 'Sub Runner'], ['spacedefender', 'SD', 'Space Defender'], ['snakearena', 'SA', 'Snake Arena'], ['stacktower', 'ST', 'Stack Tower'], ['baskettoss', 'BT', 'Basket Toss'], ['goalshot', 'GS', 'Goal Shot']] },
  { name: 'Puzzle & quiz', color: '#4B5563', games: [['2048', '2048', '2048'], ['blockfit', 'BF', 'Block Fit'], ['match3', 'M3', 'Match 3'], ['pipeconnect', 'PC', 'Pipe Connect'], ['memoryflip', 'MF', 'Memory Flip'], ['wordhunt', 'WH', 'Word Hunt'], ['quizbattle', 'QB', 'Quiz Battle'], ['mathblitz', 'MB', 'Math Blitz'], ['capitalquest', 'CQ', 'Capital Quest']] }
];

function catalog() {
  return CATEGORIES.map((c) => ({
    name: c.name,
    color: c.color,
    games: c.games.map(([id, mono, name]) => ({ id, mono, name, playable: !!ENGINES[id] }))
  }));
}

module.exports = { ENGINES, catalog };
