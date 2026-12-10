// The in-game rules guide: short sections, written for this board.
import { UNITS, TECH_NAME, TECH_TABLE, IC_COST, RESEARCH_DIE_COST, NEUTRAL_PENALTY, AXIS_ECONOMIC_TARGET } from '../engine/rules';
import type { Tech, UnitType } from '../engine/types';
import { pieceIcon } from './pieces';

const TECH_TEXT: Record<Tech, string> = {
  jets: 'Fighters defend on 5 or less.',
  rockets: 'Once per turn, in the combat phase, one AA gun may fire at an enemy industrial complex up to 3 spaces away: the owner loses IPCs equal to one die.',
  superSubs: 'Submarines attack on 3 or less.',
  longRange: 'Fighters move 6, bombers move 8.',
  industrial: 'Every unit and complex costs 1 IPC less.',
  heavyBombers: 'Attacking bombers roll 3 dice, in battle and in bombing raids.',
};

export const RULE_SECTIONS: { id: string; title: string; html: () => string }[] = [
  { id: 'goal', title: 'Winning', html: () => `
    <p>Two alliances fight: the <b>Allies</b> (Soviet Union, United Kingdom, United States) and the <b>Axis</b> (Germany, Japan).</p>
    <ul><li>The <b>Allies</b> win by holding both Axis capitals, Germany and Japan, at the same time.</li>
    <li>The <b>Axis</b> win by holding two of the three Allied capitals (Moscow, United Kingdom, Eastern USA), or when Germany and Japan together reach a production of <b>${AXIS_ECONOMIC_TARGET}</b> at the end of a round.</li>
    <li>On the winning side, the <b>individual winner</b> is the power whose production grew most, in percent, since the start.</li></ul>` },
  { id: 'turn', title: 'A turn', html: () => `
    <p>Powers play in order: Soviet Union, Germany, United Kingdom, Japan, United States. Each turn has six parts, shown in the bar at the top:</p>
    <ol><li><b>Develop weapons &amp; buy units.</b> Research dice cost ${RESEARCH_DIE_COST} IPCs each; then buy units with the rest. New units wait off the board until part 5.</li>
    <li><b>Combat movement.</b> Move units into enemy territories and sea zones you want to attack. Everything that will fight moves now.</li>
    <li><b>Combat.</b> Fight each battle on the battle board.</li>
    <li><b>Non-combat movement.</b> Units that did not move or fight may move into friendly spaces. Planes that fought fly home to land.</li>
    <li><b>Place new units</b> at your industrial complexes.</li>
    <li><b>Collect income</b> equal to the production of every territory you hold, as long as you hold your capital.</li></ol>` },
  { id: 'units', title: 'Units', html: () => `
    <p>A unit hits in battle when its die shows its attack (when attacking) or defence (when defending) number or less.</p>
    <table class="rt"><tr><th></th><th>Unit</th><th>Cost</th><th>Attack</th><th>Defence</th><th>Move</th></tr>
    ${(Object.keys(UNITS) as UnitType[]).map(k => `<tr><td>${pieceIcon(k, 'US', 30)}</td><td>${UNITS[k].name}</td><td>${UNITS[k].cost}</td><td>${UNITS[k].attack}</td><td>${UNITS[k].defense}</td><td>${UNITS[k].move}</td></tr>`).join('')}
    <tr><td>${pieceIcon('ic', 'US', 30)}</td><td>Industrial complex</td><td>${IC_COST}</td><td>–</td><td>–</td><td>–</td></tr></table>` },
  { id: 'move', title: 'Moving', html: () => `
    <ul><li><b>Land units</b> move across land borders. Armor may move 2 and <b>blitz</b>: pass through an empty enemy territory, taking it, and go on. Entering a territory with enemy units ends the move.</li>
    <li><b>Ships</b> move through sea zones; enemy ships in a zone block the way. The Panama and Suez canals can be used only if your alliance held the territories beside them at the start of your turn.</li>
    <li><b>Transports</b> carry 1 or 2 infantry, or 1 armor, or 1 AA gun. Boarding is a land unit's whole move. A transport may move before and after loading, but once it unloads its move is over. Landing in enemy territory is an <b>amphibious assault</b>.</li>
    <li><b>Planes</b> may cross land and sea. Their move covers the whole turn: a plane that flies 3 spaces to attack has the rest of its range to get home. A plane must be able to land in a territory your alliance held at the start of the turn, or (fighters) on a friendly carrier. A carrier holds 2 fighters.</li>
    <li><b>Neutral countries</b> (striped) cost ${NEUTRAL_PENALTY} IPCs the first time anyone enters them: by invading, or by flying over in combat movement. Planes cannot attack a neutral, and cannot cross one in non-combat movement until its neutrality has been broken.</li>
    <li>In combat movement, land units go only where there is a fight; reinforcing friendly territory waits for non-combat movement.</li></ul>` },
  { id: 'combat', title: 'Combat', html: () => `
    <p>Each round, every attacking unit rolls one die, then every defending unit does. Hits are taken at the same time: units the attacker hits sit on the <b>casualty line</b> and still fire back that round. The side that suffers hits chooses which of its units are lost.</p>
    <p>After each round the attacker may <b>press on</b> or <b>retreat</b> all attacking units to one territory they came from. The battle ends when one side is gone. Only land units can take a territory; a territory taken this turn cannot be used to land planes.</p>
    <ul><li><b>AA guns</b> fire once at each attacking plane before a battle starts (hit on 1), and at planes flying over them.</li>
    <li><b>Battleships</b> beside an amphibious assault may fire one supporting shot each before the landing, if the sea zone is clear.</li>
    <li><b>Submarines</b> attacking fire first; their victims do not fire back. Submarines cannot hit planes, and may withdraw from a sea battle.</li>
    <li>Units landed from the sea cannot retreat. If enemy ships hold the zone, the sea battle is fought first.</li>
    <li><b>Bombing raids:</b> bombers may attack an enemy industrial complex instead of fighting. After AA fire, each bomber rolls a die and the owner gives up that many IPCs from its treasury.</li>
    <li>Taking an enemy <b>capital</b> seizes all IPCs in that power's treasury. A power without its capital collects no income and buys nothing until it is freed. Freeing an ally's territory returns it to that ally.</li></ul>` },
  { id: 'place', title: 'Production', html: () => `
    <ul><li>New land units and planes are placed in territories with your industrial complex that you held since the start of the turn; ships go in a sea zone next to one.</li>
    <li>The complexes you start with have no limit. A complex built or captured during the game places at most as many units each turn as its territory's production (at least 1).</li>
    <li>A territory holds one AA gun and one industrial complex at most. A captured complex works for its new owner from their next turn.</li>
    <li>Units you bought but cannot place are lost.</li></ul>` },
  { id: 'tech', title: 'Weapons', html: () => `
    <p>Each research die costs ${RESEARCH_DIE_COST} IPCs. Roll them all: any <b>6</b> wins a weapon, chosen by a second roll on the table below (a weapon you already have is rolled again).</p>
    <table class="rt">${TECH_TABLE.map((t, i) => `<tr><td>${i + 1}</td><td><b>${TECH_NAME[t]}</b></td><td>${TECH_TEXT[t]}</td></tr>`).join('')}</table>` },
  { id: 'options', title: 'Optional rules', html: () => `
    <p>Chosen when a new game starts.</p>
    <ul><li><b>Total victory:</b> a side must also hold all of its own capitals to win.</li>
    <li><b>Restricted attack:</b> the Soviet Union may not attack in the first round.</li>
    <li><b>Axis weapons:</b> Germany starts with Jet Power, Japan with Super Submarines.</li>
    <li><b>No new complexes:</b> only the starting industrial complexes can be used.</li>
    <li><b>Naval placement in enemy zones:</b> new ships may be placed in a sea zone that holds enemy units.</li></ul>` },
  { id: 'controls', title: 'Using the board', html: () => `
    <ul><li><b>Move:</b> tap a space with your pieces, choose how many to move in the side panel, then tap a space glowing gold. On a computer you can also drag a piece onto a gold space.</li>
    <li><b>Unload:</b> select the sea zone, press <b>Unload these</b>, then tap a gold territory.</li>
    <li><b>Zoom:</b> the + and − buttons, or Ctrl and the mouse wheel. Drag the map to look around.</li>
    <li><b>Battles:</b> press Fight; on the battle board, roll and pick your losses, or press <b>Cheapest first</b>.</li>
    <li><b>Undo</b> takes back moves, purchases and placements that involved no dice.</li>
    <li>The game saves itself after every move in this browser. Use <b>Game → Save</b> for extra saves, or download a save file to carry the game to another device.</li></ul>` },
];

export function rulesHtml(open = 'goal'): string {
  return `<div class="rules"><nav class="rtabs">${RULE_SECTIONS.map(s => `<button data-r="${s.id}" class="${s.id === open ? 'on' : ''}">${s.title}</button>`).join('')}</nav>
    <div class="rbody">${(RULE_SECTIONS.find(s => s.id === open) ?? RULE_SECTIONS[0]).html()}</div></div>`;
}
