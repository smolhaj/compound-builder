/**
 * The shop & money window (decided with the user: "Catalog window": tabs,
 * item cards with a drawn icon, a cart and one order; "Accounts you
 * manage"; metals at spot plus dealer premiums).
 */
import { Fragment, useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { useGameStore } from '../store/gameStore';
import { decisionPending } from '../sim/felt/state';
import { Group } from './hud/common';
import { foodRecommended, fundsOf, headroom, householdOf, ownedLabel, planPreset, planQuickBuy, PRESETS, ruleOf, shortfall, tabIds, type QuickPlan } from '../sim/shopQuickBuy';
import { MATERIALS, billText, type MaterialId } from '../sim/materials';
import { useSpendGuard } from './hud/useSpendGuard';
import { usdShort } from '../sim/spendGuard';
import { foodLine, orderCost, orderProblem, payWith, prices } from '../sim/economy';
import { FOOD, KITS, kitUnits, lifeDays, pantryRows, SHOP_FOOD, type FoodItemId } from '../sim/pantry';
import { needOf } from '../sim/needs';
import {
  banksOpen, buyMetal, CARD_APR, CHARGE_OFF, JUDGMENT, minimumDue, payDebt, buyPrice, dealerOpen, METAL_KINDS, METALS, metalsValue, moveMetal, netWorth, sellMetal, sellPrice, transfer, WHERE_NAME,
  type Account, type MetalKind, type Where,
} from '../sim/finance';
import type { GameState, OrderLine } from '../sim/state';
import { buyOffer, canTrade, findContact, heatNow, INTRO_CASH, lawless, offers, peekBm, priceOfOffer, risk } from '../sim/blackMarket';
import { ToolShop } from './ToolShop';
import { kitNote } from '../sim/evenings';
import { SHELF_TABS, SHELVES, shelvesNeeding, type ShelfTab } from '../sim/shelves';
import { plansNeed, plansNeedLines } from '../sim/guidance';
import { shopIconArt } from './shopIcons';
import { ammoLimit, buyAmmo, buyGun, CALIBER, CALIBERS, CLASS_USD, GUN, GUN_GROUP, GUNS, groupOf, ammoPrices, gunPrices, issue, NFA_STAMP, practice, shopOpen, skillOf, stateBan, takeClass, type Caliber, type GunGroup, type GunModel } from '../sim/armory';
import { pluralize } from '../sim/words';
import { readinessLine } from '../sim/drillsGate';
import { DELIVERY_FEE, tripLine, tripQuote } from '../sim/deliveryTrips';
import { caloriesShort } from '../sim/units';

type Tab = ShelfTab | 'tools' | 'guns' | 'metals' | 'money';
const TABS: Array<[Tab, string]> = [...SHELF_TABS.filter(([id]) => id !== 'defense'), ['tools', 'Tools'], ['guns', 'Guns & ammo'], ['defense', 'Kit & security'], ['metals', 'Gold & silver'], ['money', 'Money']];

const C = { bg: 'rgba(22,24,20,0.98)', card: 'rgba(255,255,255,0.045)', line: 'rgba(255,255,255,0.09)', gold: '#d8c9a0', dim: 'rgba(238,238,238,0.62)', good: '#a8d080', bad: '#f0a080' };
const usd = (n: number) => `$${Math.round(n).toLocaleString('en-US')}`;
const btn = (on = false, off = false): CSSProperties => ({ padding: '4px 10px', borderRadius: 6, border: `1px solid ${on ? C.gold : C.line}`, background: on ? 'rgba(216,201,160,0.18)' : 'rgba(255,255,255,0.06)', color: '#eee', cursor: off ? 'not-allowed' : 'pointer', opacity: off ? 0.45 : 1, fontSize: 12.5 });

/** A small drawn icon per item (procedural: shapes and colors, no image files). */
export function Icon({ id, tint }: { id: string; tint?: number }) {
  const c2 = tint === undefined ? '#888' : `#${tint.toString(16).padStart(6, '0')}`;
  const s = 44;
  const g = (children: ReactNode, bg = '#2c2f28') => <svg width={s} height={s} viewBox="0 0 44 44" style={{ flex: 'none', borderRadius: 8, background: bg }}>{children}</svg>;
  const planks = (c: string) => g(<>{[10, 18, 26].map(y => <rect key={y} x="6" y={y} width="32" height="6" rx="1" fill={c} stroke="#3a2a18" strokeWidth="0.8" />)}</>);
  const bag = (c: string, t: string) => g(<><path d="M12 12 h20 l3 24 h-26 z" fill={c} /><text x="22" y="29" fontSize="8" textAnchor="middle" fill="#2a2418" fontFamily="sans-serif">{t}</text></>);
  const can = (c: string) => g(<>{[10, 22].map(x => <g key={x}><rect x={x} y="12" width="12" height="20" rx="2" fill="#b8bcc0" /><rect x={x} y="16" width="12" height="10" fill={c} /></g>)}</>);
  const box = (c: string, t = '') => g(<><rect x="8" y="12" width="28" height="22" rx="2" fill={c} /><path d="M8 18 h28" stroke="rgba(0,0,0,0.3)" /><text x="22" y="30" fontSize="8" textAnchor="middle" fill="#fff" fontFamily="sans-serif">{t}</text></>);
  const coin = (c: string, n = 3, bar = false) => g(<>{bar ? <path d="M8 30 l6 -12 h16 l6 12 z" fill={c} stroke="#7a5a10" /> : Array.from({ length: n }, (_, i) => <ellipse key={i} cx={22} cy={30 - i * 4} rx="12" ry="4" fill={c} stroke="rgba(0,0,0,0.35)" />)}</>);
  switch (id) {
    case 'lumber': return planks('#c89a62');
    case 'firewood': return g(<>{[[14, 26], [26, 26], [20, 18]].map(([x, y]) => <g key={x + '' + y}><circle cx={x} cy={y} r="6" fill="#8a6440" /><circle cx={x} cy={y} r="3" fill="#c8a070" /></g>)}</>);
    case 'fieldstone': return g(<>{[[14, 26, 8], [28, 24, 9], [20, 16, 7]].map(([x, y, r]) => <ellipse key={x} cx={x} cy={y} rx={r} ry={r * 0.75} fill="#9a9488" stroke="#5a564e" />)}</>);
    case 'concrete': case 'dome_skirtwork': case 'bunker_works': return bag('#b4b0a8', 'MIX');
    case 'roofing': return g(<>{[8, 16, 24, 32].map(x => <rect key={x} x={x} y="10" width="6" height="24" fill="#7a3428" stroke="#4a1a14" />)}</>);
    case 'hardware': return box('#5a6068', 'BOLTS');
    case 'wire': return g(<><circle cx="22" cy="22" r="11" fill="none" stroke="#a0a6aa" strokeWidth="3" /><circle cx="22" cy="22" r="6" fill="none" stroke="#a0a6aa" strokeWidth="2" /></>);
    case 'greenhouse_pro_kit': return g(<><path d="M5 34 V22 L13.5 14 L22 22 L30.5 14 L39 22 V34 Z" fill="#cfe4ea" fillOpacity="0.5" stroke="#9aa4aa" strokeWidth="1.8" /><path d="M22 22 V34 M5 28 H39" stroke="#9aa4aa" strokeWidth="1.2" /><path d="M12 31 q2 -5 4 0 M26 31 q2 -5 4 0" stroke="#5a9a3a" strokeWidth="2" fill="none" /></>);
    case 'trout_fry': return g(<><path d="M8 24 q8 -9 18 0 q-10 9 -18 0 z" fill="#a8b4ac" stroke="#5a6a62" /><path d="M26 24 l9 -6 v12 z" fill="#8a988e" /><circle cx="13" cy="22" r="1.3" fill="#222" /><path d="M10 31 q8 5 16 0" stroke="#4a8aa0" fill="none" /></>);
    case 'crayfish_stock': return g(<><ellipse cx="22" cy="26" rx="6" ry="9" fill="#8a3a24" /><path d="M16 17 q-6 -6 -8 -1 q3 6 8 6 M28 17 q6 -6 8 -1 q-3 6 -8 6" fill="#a8452b" stroke="#5a2214" /><path d="M18 35 l-3 4 M26 35 l3 4" stroke="#5a2214" strokeWidth="2" /></>);
    case 'fish_feed': return bag('#8a6a3a', 'FISH');
    case 'sheep': return g(<><ellipse cx="21" cy="25" rx="11" ry="8" fill="#ece8da" stroke="#9a9684" /><circle cx="33" cy="22" r="4.5" fill="#3a3028" /><path d="M14 32 v5 M28 32 v5" stroke="#3a3028" strokeWidth="2.5" /></>);
    case 'greenhouse_kit': return g(<><path d="M8 34 V20 L22 10 L36 20 V34 Z" fill="#cfe4ea" fillOpacity="0.5" stroke="#9aa4aa" strokeWidth="2" /><path d="M22 10 V34 M8 24 H36" stroke="#9aa4aa" strokeWidth="1.5" /></>);
    case 'fruit_trees': return g(<><rect x="20" y="24" width="4" height="12" fill="#6a4a2a" /><circle cx="22" cy="18" r="10" fill="#4f8a34" /><circle cx="17" cy="20" r="2.2" fill="#c0392b" /><circle cx="26" cy="15" r="2.2" fill="#c0392b" /></>);
    case 'seedlings': return g(<><rect x="12" y="26" width="20" height="10" fill="#6a4a2a" /><path d="M16 26 v-8 M22 26 v-12 M28 26 v-7" stroke="#5a9a3a" strokeWidth="2.5" /></>);
    case 'staples': return bag('#d8c8a0', 'RICE');
    case 'f:bucket': return g(<><path d="M12 12 h20 l-2 24 h-16 z" fill="#f2f0ea" stroke="#b8b4a8" /><rect x="10" y="9" width="24" height="5" rx="1.5" fill={c2} /></>);
    case 'f:can10': return g(<><rect x="12" y="9" width="20" height="27" rx="2" fill="#c8ccd0" /><rect x="12" y="15" width="20" height="13" fill={c2} /><ellipse cx="22" cy="9" rx="10" ry="2" fill="#a8acb0" /></>);
    case 'f:sack': return g(<><path d="M12 12 q10 -5 20 0 l3 22 q-13 4 -26 0 z" fill={c2} stroke="rgba(0,0,0,0.25)" /><path d="M14 13 q8 3 16 0" stroke="rgba(0,0,0,0.3)" fill="none" /></>);
    case 'f:bag': return g(<><path d="M13 10 h18 l2 26 h-22 z" fill={c2} stroke="rgba(0,0,0,0.2)" /><path d="M13 10 l3 -3 h12 l3 3" fill={c2} stroke="rgba(0,0,0,0.25)" /><rect x="15" y="20" width="14" height="7" fill="rgba(60,90,160,0.5)" /></>);
    case 'f:jug': return g(<><path d="M13 14 h16 v22 h-16 z" fill={c2} opacity="0.85" /><rect x="16" y="9" width="6" height="5" fill="#2a2a2a" /><path d="M26 14 q6 0 4 8" stroke={c2} strokeWidth="3" fill="none" /></>);
    case 'f:honey': return g(<><rect x="12" y="13" width="20" height="23" rx="4" fill={c2} opacity="0.9" /><rect x="15" y="9" width="14" height="5" rx="1" fill="#c8a040" /></>);
    case 'f:jar': return g(<>{[10, 23].map(x => <g key={x}><rect x={x} y="14" width="11" height="20" rx="3" fill={c2} opacity="0.85" /><rect x={x + 1} y="11" width="9" height="4" fill="#c8a040" /></g>)}</>);
    case 'f:case': return box(c2, '');
    case 'f:can': return can(c2);
    case 'f:pack': return box('#8ab0c8', 'MEAT');
    case 'canned': return can('#b04a30');
    case 'frozen': return box('#8ab0c8', 'MEAT');
    case 'seed': return bag('#9a8ac0', 'F1');
    case 'seed_heirloom': return bag('#c8b070', 'HEIR');
    case 'seed_saved': return bag('#b8a070', 'MINE');
    case 'seed_cover': return bag('#7aa860', 'CLOVER');
    case 'canner': return g(<><ellipse cx="22" cy="14" rx="12" ry="4" fill="#b8bcc0" /><path d="M10 14 v18 q12 6 24 0 v-18" fill="#9aa0a6" /><circle cx="22" cy="9" r="3.5" fill="#e8e4dc" stroke="#555" /><path d="M22 9 l2 -2" stroke="#c03030" /></>);
    case 'dehydrator': return g(<>{[12, 18, 24, 30].map(y => <rect key={y} x="9" y={y - 3} width="26" height="4" rx="1.5" fill={y % 12 ? '#d8b060' : '#c89048'} />)}<rect x="8" y="9" width="28" height="3" fill="#4a4a4a" /></>);
    case 'crocks': return g(<>{[12, 26].map(x => <g key={x}><path d={`M${x - 6} 16 h12 l1.5 16 q-7.5 3 -15 0 z`} fill="#b09060" stroke="#6a5030" /><ellipse cx={x} cy="16" rx="6" ry="2" fill="#8a7a50" /></g>)}</>);
    case 'grain_mill': return g(<><rect x="12" y="28" width="20" height="5" fill="#6a5030" /><path d="M16 28 l3 -14 h6 l3 14 z" fill="#8a8e92" /><path d="M31 18 h7 v-4" stroke="#8a8e92" strokeWidth="2.5" fill="none" /><circle cx="38" cy="13" r="2.5" fill="#6a5030" /></>);
    case 'manure': case 'compost': return g(<><path d="M8 34 q14 -22 28 0 z" fill={id === 'manure' ? '#6a4a2a' : '#4a3a24'} /><path d="M16 28 q6 -4 12 0" stroke="rgba(255,255,255,0.18)" fill="none" /></>);
    case 'lids': return g(<>{[0, 1, 2].map(i => <ellipse key={i} cx="22" cy={18 + i * 6} rx="11" ry="3" fill="#c8a040" stroke="#7a5a10" />)}</>);
    case 'meds': return g(<><rect x="8" y="12" width="28" height="22" rx="3" fill="#e8e4dc" /><path d="M22 16 v14 M15 23 h14" stroke="#c03030" strokeWidth="4" /></>);
    case 'hygiene': return g(<><rect x="9" y="14" width="12" height="20" rx="3" fill="#7ab0d8" /><circle cx="29" cy="24" r="8" fill="#f2f0ea" /><circle cx="29" cy="24" r="3" fill="#c8c4bc" /></>);
    case 'tent': return g(<><path d="M6 34 L22 10 L38 34 Z" fill="#c9a24a" stroke="#6a5220" strokeWidth="1.5" /><path d="M22 10 L17 34 H27 Z" fill="#2a2418" /></>);
    case 'sleeping_bag': return g(<><rect x="6" y="15" width="32" height="14" rx="7" fill="#3a6a5a" stroke="#1f3a30" /><path d="M12 15 v14 M20 15 v14 M28 15 v14" stroke="#1f3a30" /></>);
    case 'traps': return g(<><rect x="10" y="20" width="24" height="10" fill="#c8a070" /><path d="M12 20 q10 -10 20 0" fill="none" stroke="#9aa0a4" strokeWidth="2" /></>);
    case 'fuel': case 'stabilizer': return g(<><path d="M12 12 h16 l6 6 v18 h-22 z" fill={id === 'fuel' ? '#b83a2a' : '#3a7ab8'} /><rect x="26" y="8" width="5" height="6" fill="#333" /></>);
    case 'plow': return g(<path d="M6 30 q16 -16 32 0 v4 h-32 z" fill="#d8a020" stroke="#7a5a10" />);
    case 'excavator': case 'dome_dig': case 'dome_rock': case 'dome_shoring': case 'dome_dewater': return g(<><rect x="8" y="24" width="18" height="8" fill="#e0b020" /><path d="M26 26 l8 -10 l4 6" stroke="#e0b020" strokeWidth="3" fill="none" /><rect x="8" y="32" width="18" height="4" fill="#333" /></>);
    case 'pipe': return g(<><circle cx="22" cy="22" r="12" fill="none" stroke="#c84a30" strokeWidth="4" /></>);
    case 'cable': return g(<><circle cx="22" cy="22" r="12" fill="none" stroke="#2a2a2a" strokeWidth="5" /><circle cx="22" cy="22" r="12" fill="none" stroke="#c8a040" strokeWidth="1" /></>);
    case 'fixtures': return g(<><rect x="10" y="16" width="24" height="14" rx="3" fill="#f0eee8" /><path d="M22 10 v6" stroke="#aaa" strokeWidth="3" /></>);
    case 'pump': case 'drilling': return g(<><rect x="18" y="6" width="8" height="32" fill={id === 'pump' ? '#3a6ab0' : '#888'} /><path d="M14 38 h16" stroke="#555" strokeWidth="3" /></>);
    case 'tank': case 'septic_tank': return g(<rect x="8" y="12" width="28" height="22" rx="10" fill={id === 'tank' ? '#3a6a9a' : '#8a8a80'} />);
    case 'solar_panel': return g(<><rect x="6" y="10" width="32" height="22" fill="#1a2a4a" stroke="#aab" />{[16, 26].map(x => <path key={x} d={`M${x} 10 v22`} stroke="#aab" strokeWidth="0.6" />)}<path d="M6 21 h32" stroke="#aab" strokeWidth="0.6" /></>);
    case 'battery': case 'inverter': case 'generator': return box(id === 'battery' ? '#3a4a3a' : id === 'inverter' ? '#4a4a5a' : '#c84020', id === 'battery' ? '48V' : id === 'inverter' ? 'AC' : 'GEN');
    case 'container': return box('#9a3a2a', '20 FT');
    case 'blast_door': case 'egress_hatch': case 'passage_hatch': return g(<><rect x="10" y="6" width="24" height="32" rx="2" fill="#5a6058" stroke="#2a2e28" strokeWidth="2" /><circle cx="22" cy="22" r="5" fill="none" stroke="#c8c8c0" strokeWidth="2" /></>);
    case 'nbc_filter': case 'filter_set': case 'blast_valve': return g(<><circle cx="22" cy="22" r="13" fill="#5a6058" /><circle cx="22" cy="22" r="7" fill="#2a2e28" />{[0, 60, 120].map(a => <path key={a} d="M22 15 v14" stroke="#9aa" transform={`rotate(${a} 22 22)`} />)}</>);
    case 'rebar': return g(<>{[12, 18, 24, 30].map(x => <path key={x} d={`M${x} 6 v32`} stroke="#8a4a2a" strokeWidth="3" />)}</>);
    case 'membrane': case 'faraday_mesh': case 'lead_sheet': case 'culvert': return g(<rect x="8" y="10" width="28" height="24" rx={id === 'culvert' ? 12 : 1} fill={id === 'membrane' ? '#1a1a1a' : id === 'faraday_mesh' ? '#b87333' : id === 'lead_sheet' ? '#707880' : '#9aa0a4'} />);
    case 'water_jugs': return g(<><rect x="12" y="12" width="20" height="24" rx="5" fill="#5a9ad0" opacity="0.85" /><rect x="18" y="7" width="8" height="6" fill="#3a6a9a" /></>);
    case 'ibc_tote': return g(<><rect x="8" y="9" width="28" height="26" fill="#e8e8e0" /><path d="M8 18 h28 M8 27 h28 M17 9 v26 M27 9 v26" stroke="#888" /><rect x="8" y="35" width="28" height="3" fill="#8a6a40" /></>);
    case 'hand_pump': return g(<><rect x="19" y="10" width="6" height="28" fill="#7a8088" /><path d="M22 14 L36 8" stroke="#3a3e44" strokeWidth="3" strokeLinecap="round" /><path d="M19 18 h-8 v4" stroke="#7a8088" strokeWidth="3" fill="none" /><path d="M11 25 v4" stroke="#5a9ad0" strokeWidth="2" /></>);
    case 'potassium_iodide': return g(<><rect x="8" y="12" width="28" height="20" rx="2" fill="#e8e4dc" />{[14, 22, 30].map(x => [18, 26].map(y => <circle key={`${x}${y}`} cx={x} cy={y} r="2.6" fill="#c8c4bc" />))}</>);
    case 'geiger_counter': return g(<><rect x="12" y="8" width="20" height="30" rx="3" fill="#d8b43a" stroke="#6a5a1a" /><rect x="15" y="12" width="14" height="9" fill="#2a3a22" /><path d="M17 18 l3 -3 l3 4 l3 -5" stroke="#9ad06a" fill="none" /><circle cx="22" cy="29" r="4" fill="#4a4a40" /></>);
    case 'water_trailer': return g(<><rect x="8" y="12" width="26" height="16" rx="8" fill="#e8e8e0" /><circle cx="14" cy="32" r="4" fill="#222" /><circle cx="28" cy="32" r="4" fill="#222" /><path d="M34 26 h6" stroke="#888" strokeWidth="2" /></>);
    case 'water_filter': return g(<><rect x="14" y="6" width="16" height="30" rx="3" fill="#c8ccd0" /><path d="M22 36 v4" stroke="#5a9ad0" strokeWidth="2" /></>);
    case 'water_bleach': return g(<><rect x="13" y="12" width="18" height="26" rx="4" fill="#f0f0e8" stroke="#9a9a90" /><rect x="17" y="6" width="10" height="7" fill="#3a6ac0" /><rect x="15" y="20" width="14" height="9" fill="#3a6ac0" opacity="0.8" /></>);
    case 'ro_system': case 'softener': return g(<>{[12, 22, 32].map(x => <rect key={x} x={x - 4} y="10" width="8" height="24" rx="3" fill={id === 'ro_system' ? '#5a8ab0' : '#c8ccd0'} />)}</>);
    case 'greywater': return g(<><path d="M8 14 h16 v12 h12" fill="none" stroke="#7a8a6a" strokeWidth="4" /><ellipse cx="34" cy="32" rx="7" ry="3" fill="#5a7a3a" /></>);
    case 'plate_carrier': return g(<path d="M12 8 h20 v6 l4 4 v18 h-28 v-18 l4 -4 z" fill="#4a5a3a" stroke="#2a3020" />);
    case 'ifak': return g(<><rect x="10" y="12" width="24" height="20" rx="3" fill="#3a3a30" /><path d="M22 16 v12 M16 22 h12" stroke="#c03030" strokeWidth="3" /></>);
    case 'nvg': case 'thermal': return g(<><rect x="8" y="16" width="24" height="12" rx="4" fill="#333" /><circle cx="34" cy="22" r="5" fill={id === 'nvg' ? '#3a9a4a' : '#d06a2a'} /></>);
    case 'radios': return g(<>{[13, 29].map((x, i) => <g key={x}><rect x={x - 6} y="13" width="12" height="23" rx="2.5" fill={i ? '#d8a020' : '#6a7078'} stroke="#14161a" strokeWidth="1.2" /><path d={`M${x + 4} 13 v-7`} stroke="#aab0b6" strokeWidth="2" strokeLinecap="round" /><rect x={x - 4} y="16" width="8" height="5" rx="1" fill="#7ac090" /><circle cx={x} cy="27" r="2.2" fill="#14161a" /><path d={`M${x - 3} 32 h6`} stroke="#14161a" strokeWidth="1.2" /></g>)}</>);
    case 'cameras': case 'thermal_cam': return g(<><rect x="8" y="16" width="22" height="10" rx="2" fill="#e0e0d8" /><circle cx="10" cy="21" r="3" fill={id === 'cameras' ? '#333' : '#d06a2a'} /><path d="M24 26 v10" stroke="#888" strokeWidth="2" /></>);
    case 'driveway_alarm': case 'tripwire': return g(<><path d="M6 30 h32" stroke="#888" strokeDasharray={id === 'tripwire' ? '2 2' : undefined} /><rect x="16" y="14" width="12" height="12" rx="2" fill="#3a6a9a" /></>);
    case 'ai_sensor_module': return g(<><rect x="12" y="14" width="24" height="20" rx="3" fill="#2c3a4a" /><circle cx="24" cy="24" r="6" fill="#7fd0ff" /><circle cx="24" cy="24" r="2.5" fill="#102030" /><path d="M16 12 h4 M28 12 h4" stroke="#9cc070" strokeWidth="2" /></>);
    case 'floodlights': return g(<><path d="M14 14 l10 6 v6 l-10 6 z" fill="#555" /><path d="M24 20 l14 -6 v20 l-14 -6" fill="#ffe08a" opacity="0.8" /></>);
    case 'gen_baffles': case 'gen_vault': return g(<><rect x="8" y="14" width="28" height="20" rx="2" fill={id === 'gen_vault' ? '#4a4e52' : '#8a7a5a'} />{[12, 18, 24, 30].map(x => <path key={x} d={`M${x} 17 v14`} stroke="#222" strokeWidth="2" />)}</>);
    case 'wall_insulation': return g(<><rect x="8" y="8" width="28" height="28" fill="#d8b878" />{[14, 22, 30].map(y => <path key={y} d={`M8 ${y} q4 -4 7 0 t7 0 t7 0 t7 0`} stroke="#a07840" fill="none" />)}</>);
    case 'blackout_curtains': return g(<><rect x="8" y="8" width="28" height="3" fill="#777" />{[10, 18, 26].map(x => <path key={x} d={`M${x} 11 q4 12 0 24 h8 q-4 -12 0 -24 z`} fill="#2a2a34" />)}</>);
    case 'ground_sensor': return g(<><path d="M6 30 h32" stroke="#6a5a3a" strokeWidth="3" /><path d="M14 30 v-10 M22 30 v-14 M30 30 v-8" stroke="#9aa098" strokeWidth="3" /><circle cx="14" cy="18" r="2.5" fill="#6fbf6f" /><circle cx="22" cy="14" r="2.5" fill="#6fbf6f" /><circle cx="30" cy="20" r="2.5" fill="#6fbf6f" /></>);
    case 'puppy': return g(<><ellipse cx="22" cy="28" rx="10" ry="6" fill="#d8b878" /><circle cx="14" cy="22" r="6" fill="#d8b878" /><ellipse cx="9" cy="18" rx="2.5" ry="4" fill="#9a7a48" /><circle cx="12" cy="21" r="1" fill="#222" /><circle cx="11" cy="25" r="1.4" fill="#222" /></>);
    case 'cat': return g(<><ellipse cx="22" cy="29" rx="10" ry="6" fill="#8a8a92" /><circle cx="14" cy="22" r="6" fill="#8a8a92" /><path d="M9 18 l2 -6 l4 4 z M16 16 l4 -4 l1 6 z" fill="#6a6a72" /><circle cx="12" cy="21" r="1" fill="#222" /><path d="M31 28 q8 -2 5 -12" fill="none" stroke="#8a8a92" strokeWidth="3" strokeLinecap="round" /></>);
    case 'dogbed': return g(<><ellipse cx="22" cy="28" rx="14" ry="7" fill="#7a6a9a" /><ellipse cx="22" cy="26" rx="10" ry="4" fill="#a898c8" /></>);
    case 'kibble': return bag('#a86a3a', 'DOG');
    case 'reading_glasses': return g(<><circle cx="14" cy="24" r="7" fill="#cfe4ea" fillOpacity="0.5" stroke="#4a3a28" strokeWidth="2" /><circle cx="30" cy="24" r="7" fill="#cfe4ea" fillOpacity="0.5" stroke="#4a3a28" strokeWidth="2" /><path d="M21 24 h2 M7 22 l-3 -4 M37 22 l3 -4" stroke="#4a3a28" strokeWidth="2" fill="none" /></>);
    case 'cane': return g(<path d="M16 38 V16 a7 7 0 0 1 14 0 h-4 a3 3 0 0 0 -6 0 V38 z" fill="#a8774a" stroke="#4a3018" />);
    case 'doghouse': return g(<><path d="M8 34 V22 L22 10 L36 22 V34 Z" fill="#a8774a" stroke="#4a3018" /><path d="M17 34 v-9 a5 5 0 0 1 10 0 v9 z" fill="#2a1e10" /></>);
    case 'dog': return g(<path d="M10 30 v-10 l6 -6 h4 l2 -4 l4 4 v6 h10 v10 h-4 v-6 h-14 v6 z" fill="#8a6a40" />);
    case 'security_door': case 'safe_room_hardened': return g(<><rect x="10" y="5" width="24" height="34" fill="#4e5450" stroke="#222622" strokeWidth="2.5" /><rect x="14" y="10" width="16" height="24" fill="none" stroke="#2c302c" strokeWidth="1.5" />{[12, 22, 32].map(y => <rect key={y} x="8" y={y - 2} width="4" height="4" fill="#9a9e98" />)}<circle cx="29" cy="22" r="2.5" fill="#d0b060" /></>);
    case 'clinic_suite': return g(<><rect x="6" y="12" width="32" height="24" rx="2" fill="#e8ecec" stroke="#6a7a7a" strokeWidth="2" /><path d="M22 16 v16 M14 24 h16" stroke="#c0352b" strokeWidth="5" /></>);
    case 'radio_mast': return g(<><path d="M22 6 L14 38 M22 6 L30 38 M16 28 h12 M18 18 h8" stroke="#8a9098" strokeWidth="2" fill="none" /><path d="M10 10 a12 12 0 0 1 0 12 M34 10 a12 12 0 0 0 0 12" stroke="#d8b84a" strokeWidth="2" fill="none" /></>);
    case 'gate_intercom': return g(<><rect x="16" y="6" width="12" height="32" fill="#5a625e" stroke="#222622" strokeWidth="2" /><circle cx="22" cy="14" r="4" fill="#223" stroke="#9fd0e0" strokeWidth="1.5" /><rect x="18" y="22" width="8" height="6" fill="#8a9098" /><circle cx="22" cy="33" r="1.5" fill="#d83" /></>);
    case 'gate_motor': return g(<><rect x="6" y="14" width="32" height="20" fill="none" stroke="#6a7068" strokeWidth="3" /><rect x="10" y="18" width="24" height="12" fill="#c8a020" /><path d="M14 18 v12 M20 18 v12 M26 18 v12 M32 18 v12" stroke="#3a3e38" strokeWidth="1.5" /></>);
    case 'flares': return g(<><path d="M10 34 L22 14" stroke="#a33" strokeWidth="5" strokeLinecap="round" /><circle cx="26" cy="10" r="6" fill="#ffd870" opacity="0.9" /><path d="M26 1 v4 M35 10 h-4 M33 3 l-3 3 M17 3 l3 3" stroke="#ffd870" strokeWidth="2" /></>);
    case 'bollards': return g(<><path d="M4 36 h36" stroke="#3a3d3a" strokeWidth="3" />{[9, 17, 25, 33].map(x => <g key={x}><rect x={x - 2.5} y="14" width="5" height="22" fill="#c8a020" stroke="#222622" strokeWidth="1.5" /><rect x={x - 2.5} y="20" width="5" height="3" fill="#222622" /></g>)}</>);
    case 'dome_earthbag': case 'dome_geodesic_kit': case 'dome_glass_kit': case 'dome_arcology_kit': case 'dome_geodesic_panels': case 'dome_glass_panels': case 'dome_arcology_panels': case 'dome_air_plant': case 'dome_airlock': case 'dome_fitout': {
      // one dome silhouette, tinted by the kit: earth, film frame, glass, composite; the plant, lock and fit-out are small parts under it
      const tint = { dome_earthbag: '#a89068', dome_geodesic_kit: '#cfe6e8', dome_glass_kit: '#8fc4dc', dome_arcology_kit: '#7ad8e8', dome_geodesic_panels: '#cfe6e8', dome_glass_panels: '#8fc4dc', dome_arcology_panels: '#7ad8e8', dome_air_plant: '#9aa0a8', dome_airlock: '#7a8088', dome_fitout: '#8aa070' }[id];
      return g(<><path d="M5 34 A17 20 0 0 1 39 34 Z" fill={tint} fillOpacity="0.55" stroke="#26333a" strokeWidth="2" /><path d="M22 14 V34 M13 20 L31 34 M31 20 L13 34 M8 28 H36" stroke="#26333a" strokeWidth="1" fill="none" opacity="0.7" /><rect x="3" y="34" width="38" height="3" fill="#5a5a54" /></>);
    }
    case 'sally_gate': return g(<><path d="M6 36 V12 M38 36 V12" stroke="#6a7068" strokeWidth="4" /><path d="M10 36 V16 M34 36 V16 M10 16 h24" stroke="#8a9098" strokeWidth="2.5" fill="none" />{[14, 18, 22, 26, 30].map(x => <path key={x} d={`M${x} 16 v20`} stroke="#9a9a9a" strokeWidth="1.5" />)}</>);
    case 'trellis_gates': return g(<><rect x="9" y="6" width="26" height="32" fill="none" stroke="#6a7068" strokeWidth="3" /><path d="M9 6 L35 38 M35 6 L9 38 M9 22 h26 M22 6 v32" stroke="#9a9a9a" strokeWidth="2" /></>);
    case 'gate_house': return g(<><rect x="8" y="14" width="20" height="22" fill="#5a625e" stroke="#222622" strokeWidth="2" /><rect x="12" y="18" width="12" height="8" fill="#7aa0b0" /><path d="M28 28 h12" stroke="#d8b84a" strokeWidth="3" /><path d="M6 14 h24" stroke="#222622" strokeWidth="3" /></>);
    case 'window_shutters': return g(<><rect x="8" y="8" width="28" height="28" fill="#2a3a4a" />{[10, 14, 18, 22, 26, 30, 34].map(y => <rect key={y} x="8" y={y} width="28" height="3" fill="#7a8088" stroke="#3a3e44" strokeWidth="0.6" />)}</>);
    case 'ballistic_panels': return g(<><rect x="8" y="8" width="28" height="28" fill="#3a5a6a" stroke="#202c34" strokeWidth="2" /><path d="M10 34 L34 10 M10 24 L24 10" stroke="#9fd0e0" strokeWidth="1.2" opacity="0.7" /><circle cx="26" cy="22" r="2" fill="#202c34" /></>);
    case 'bugout_bag': return g(<><rect x="12" y="10" width="20" height="26" rx="5" fill="#5a6a3a" stroke="#2e3820" strokeWidth="2" /><rect x="15" y="20" width="14" height="9" rx="2" fill="#4a5a2e" /><path d="M16 10 q6 -7 12 0" fill="none" stroke="#2e3820" strokeWidth="2.5" /></>);
    case 'bugout_cache': return g(<><path d="M4 32 h36" stroke="#5a4a30" strokeWidth="3" /><rect x="12" y="14" width="9" height="16" rx="2" fill="#3a5a8a" stroke="#1e3050" /><rect x="23" y="18" width="9" height="12" rx="2" fill="#3a5a8a" stroke="#1e3050" /><path d="M8 38 h28" stroke="#3a3020" strokeWidth="2" strokeDasharray="3 2" /></>);
    case 'steel_door': case 'safe_room': return g(<><rect x="12" y="6" width="20" height="32" fill="#6a7068" stroke="#3a3e38" strokeWidth="2" /><circle cx="28" cy="22" r="2" fill="#ccc" /></>);
    case 'window_bars': return g(<><rect x="8" y="8" width="28" height="28" fill="#2a3a4a" />{[14, 20, 26, 32].map(x => <path key={x} d={`M${x} 8 v28`} stroke="#9a9a9a" strokeWidth="2" />)}</>);
    case 'sandbags': return g(<>{[[12, 30], [24, 30], [18, 22], [30, 22]].map(([x, y]) => <ellipse key={x + '' + y} cx={x} cy={y} rx="7" ry="4" fill="#b8a070" stroke="#7a6a48" />)}</>);
    case 'fishing_gear': return g(<><path d="M10 36 L34 8" stroke="#8a6a40" strokeWidth="2" /><path d="M34 8 q4 14 -6 22" fill="none" stroke="#ccc" strokeWidth="0.8" /><circle cx="14" cy="31" r="3" fill="#555" /></>);
    case 'snares': return g(<><circle cx="22" cy="24" r="9" fill="none" stroke="#aaa" strokeWidth="1.5" /><path d="M22 15 v-8" stroke="#aaa" strokeWidth="1.5" /></>);
    case 'smoker': return g(<><rect x="12" y="14" width="20" height="22" fill="#5a4a3a" /><path d="M16 14 l6 -6 l6 6" fill="#3a3028" /><path d="M24 8 q2 -4 0 -6" stroke="#aaa" fill="none" /></>);
    case 'gun_safe': return g(<><rect x="10" y="6" width="24" height="32" rx="2" fill="#2a2e2a" stroke="#555" /><circle cx="22" cy="20" r="5" fill="none" stroke="#c8a040" strokeWidth="2" /><path d="M28 26 h3" stroke="#c8a040" strokeWidth="2" /></>);
    case 'gun_cleaning': return g(<><path d="M8 34 L36 10" stroke="#8a8a8a" strokeWidth="3" /><rect x="10" y="22" width="8" height="12" rx="1" fill="#3a6a3a" /></>);
    case 'rifle': return g(<path d="M4 24 h26 l6 -3 h4 v4 h-10 l-4 5 h-6 l2 -5 h-18 z" fill="#b08858" stroke="#5a4028" />);
    case 'ar': return g(<><path d="M3 22 h7 v-2 h20 l4 -1 h7 v3 h-7 v2 h-9 l-3 7 h-4 l1 -7 h-3 l-2 6 h-4 l1 -6 h-8 z" fill="#2a2c2e" stroke="#6a6e72" /><path d="M20 24 l1 8 h3 l-1 -8 z" fill="#3a3c3e" /></>);
    case 'ak': return g(<><path d="M3 21 h9 v2 h18 l5 -1 h6 v2 h-6 l-2 1 h-8 l-2 6 h-4 l1 -6 h-6 l-1 4 h-4 v-4 h-6 z" fill="#8a5a30" stroke="#4a3018" /><path d="M14 23 h16 v2 h-16 z" fill="#3a3a3c" /><path d="M21 25 q1 5 4 8 l3 -1 q-3 -3 -3 -7 z" fill="#3a3a3c" /></>);
    case 'smg': return g(<><path d="M6 19 h24 l3 1 h5 v3 h-8 v2 h-6 l-2 7 h-4 l1 -7 h-4 v4 h-3 v-4 h-6 z" fill="#232528" stroke="#6a6e72" /><path d="M19 25 q0 6 2 9 l3 -1 q-2 -3 -2 -8 z" fill="#232528" /></>);
    case 'shotgun': return g(<path d="M4 23 h30 v3 h-12 l-3 5 h-6 l2 -5 h-11 z" fill="#9a7a58" stroke="#5a4028" />);
    case 'handgun': return g(<path d="M12 16 h20 v6 h-10 l-2 10 h-6 l2 -10 h-4 z" fill="#8a8e92" stroke="#c8ccd0" />);
    case 'ammo': return g(<>{[10, 17, 24, 31].map(x => <g key={x}><rect x={x} y="16" width="5" height="18" fill="#c8a040" /><path d={`M${x} 16 q2.5 -6 5 0`} fill="#b87333" /></g>)}</>);
    case 'gold_coin': return coin('#e0b030');
    case 'gold_bar': return coin('#e0b030', 1, true);
    case 'silver_coin': case 'silver_round': return coin('#c8ccd0');
    case 'junk_silver': return g(<>{[[14, 18], [26, 16], [20, 26], [30, 28], [12, 30]].map(([x, y]) => <circle key={x + '' + y} cx={x} cy={y} r="6" fill="#c0c4c8" stroke="#808488" />)}</>);
    case 'games': return g(<><rect x="8" y="12" width="20" height="24" rx="2" fill="#f2efe6" stroke="#6a6a60" /><text x="18" y="29" textAnchor="middle" fontSize="14" fill="#b03a3a">A</text><rect x="19" y="8" width="18" height="22" rx="2" fill="#f2efe6" stroke="#6a6a60" transform="rotate(12 28 19)" /><circle cx="29" cy="20" r="3" fill="#2a2a2a" transform="rotate(12 28 19)" /></>);
    case 'instrument': return g(<><ellipse cx="17" cy="28" rx="9" ry="8" fill="#b57a3a" stroke="#6a4520" /><circle cx="17" cy="28" r="3" fill="#2a1a10" /><rect x="22" y="9" width="4" height="20" rx="1.5" fill="#6a4520" transform="rotate(35 24 19)" /><rect x="31" y="6" width="6" height="7" rx="1" fill="#3a2a1a" transform="rotate(35 34 9)" /></>);
    case 'novels': return g(<>{[[9, '#6a8aa8'], [15, '#a8644a'], [21, '#7a9a5a'], [27, '#c8a85a']].map(([x, c]) => <rect key={String(x)} x={Number(x)} y={12} width="6" height="24" rx="1" fill={String(c)} stroke="rgba(0,0,0,0.3)" />)}<rect x="33" y="16" width="5" height="20" rx="1" fill="#8a6a9a" transform="rotate(10 35 26)" /></>);
    case 'manuals': return g(<><rect x="9" y="9" width="26" height="28" rx="2" fill="#4a6a4a" stroke="#223" /><rect x="13" y="13" width="18" height="6" fill="#e8dfc0" /><path d="M13 24 h18 M13 28 h14 M13 32 h16" stroke="#e8dfc0" strokeWidth="1.4" /></>);
    case 'game_pieces': return g(<><rect x="8" y="14" width="14" height="20" rx="2" fill="#f2efe6" stroke="#6a6a60" transform="rotate(-8 15 24)" /><text x="15" y="29" textAnchor="middle" fontSize="12" fill="#b03a3a" transform="rotate(-8 15 24)">K</text><rect x="26" y="22" width="12" height="12" rx="2" fill="#f2efe6" stroke="#6a6a60" /><circle cx="30" cy="26" r="1.3" fill="#222" /><circle cx="34" cy="30" r="1.3" fill="#222" /><circle cx="30" cy="30" r="1.3" fill="#222" /><circle cx="34" cy="26" r="1.3" fill="#222" /></>);
    case 'guitar_strings': return g(<><rect x="6" y="12" width="32" height="20" rx="2" fill="#e8dfc0" stroke="#8a7a50" />{[16, 20, 24, 28].map(y => <path key={y} d={`M9 ${y} h26`} stroke="#8a6a3a" strokeWidth="1" />)}<circle cx="32" cy="22" r="3" fill="#c8a040" /></>);
    case 'music_player': return g(<><rect x="9" y="12" width="26" height="22" rx="4" fill="#3a3c40" stroke="#6a6e72" /><circle cx="17" cy="26" r="5" fill="#222" stroke="#8a8e92" /><circle cx="28" cy="26" r="3" fill="#222" stroke="#8a8e92" /><rect x="13" y="15" width="18" height="4" rx="1" fill="#7fd08a" /><path d="M32 12 l4 -6" stroke="#8a8e92" strokeWidth="1.5" /></>);
    case 'batteries': return g(<>{[11, 19, 27].map(x => <g key={x}><rect x={x} y="12" width="6" height="22" rx="1.5" fill="#c8a040" /><rect x={x} y="12" width="6" height="6" rx="1.5" fill="#2a2a2a" /><rect x={x + 1.5} y="9" width="3" height="3" fill="#aaa" /></g>)}</>);
    case 'paperbacks_bag': return g(<><path d="M10 14 h24 l2 22 h-28 z" fill="#c8b890" stroke="#7a6a48" />{[[14, '#a8644a'], [20, '#6a8aa8'], [26, '#7a9a5a']].map(([x, c]) => <rect key={String(x)} x={Number(x)} y="8" width="5" height="12" rx="1" fill={String(c)} />)}</>);
    case 'toys': return g(<><rect x="9" y="24" width="12" height="12" fill="#d8503a" stroke="#7a2a1a" /><rect x="23" y="24" width="12" height="12" fill="#3a78d8" stroke="#1a3a7a" /><rect x="16" y="12" width="12" height="12" fill="#e8c83a" stroke="#8a7210" /><circle cx="22" cy="18" r="2" fill="#7a5a10" /></>);
    case 'picture_books': return g(<><rect x="8" y="14" width="18" height="22" rx="2" fill="#e8a8b8" stroke="#8a4a5a" /><circle cx="17" cy="23" r="4" fill="#f8e068" /><path d="M12 31 q5 -4 10 0" stroke="#4a8a4a" strokeWidth="2" fill="none" /><rect x="24" y="10" width="14" height="22" rx="2" fill="#8ac8e8" stroke="#3a6a8a" transform="rotate(8 31 21)" /></>);
    case 'course_firstaid': case 'course_ham': case 'course_engines': case 'course_welding': case 'course_carpentry': case 'course_wiring': case 'course_gardening': case 'course_husbandry': case 'course_canning': case 'course_hunter': {
      const sym = ({
        course_firstaid: <><path d="M22 14 v14 M15 21 h14" stroke="#c03030" strokeWidth="4" /></>,
        course_ham: <><path d="M14 30 l8 -16 l8 16 z" fill="none" stroke="#e8dfc0" strokeWidth="2" /><path d="M22 14 v-4" stroke="#e8dfc0" strokeWidth="2" /></>,
        course_engines: <><circle cx="22" cy="22" r="6" fill="none" stroke="#e8dfc0" strokeWidth="2.5" />{[0, 60, 120, 180, 240, 300].map(a => <path key={a} d="M22 12 v3" stroke="#e8dfc0" strokeWidth="2.5" transform={`rotate(${a} 22 22)`} />)}</>,
        course_welding: <><path d="M14 30 l10 -10" stroke="#e8dfc0" strokeWidth="3" /><path d="M24 20 l6 -6 M26 24 l6 -2 M22 17 l2 -7" stroke="#ffb040" strokeWidth="2" /></>,
        course_carpentry: <><path d="M13 30 l15 -15" stroke="#e8dfc0" strokeWidth="3" /><rect x="24" y="12" width="9" height="6" rx="1" fill="#c8a85a" transform="rotate(45 28 15)" /></>,
        course_wiring: <><path d="M24 11 l-7 12 h6 l-3 10 l10 -14 h-6 l4 -8 z" fill="#f2d038" stroke="#8a7210" /></>,
        course_gardening: <><path d="M22 32 v-12" stroke="#7ac060" strokeWidth="2.5" /><path d="M22 24 q-8 -2 -8 -10 q8 0 8 10 M22 20 q8 -2 8 -9 q-8 0 -8 9" fill="#5a9a3a" /></>,
        course_husbandry: <><ellipse cx="22" cy="24" rx="9" ry="6" fill="#e8dfc0" /><circle cx="31" cy="20" r="3.5" fill="#e8dfc0" /><path d="M16 29 v5 M26 29 v5" stroke="#e8dfc0" strokeWidth="2" /></>,
        course_hunter: <><circle cx="22" cy="22" r="8" fill="none" stroke="#e8dfc0" strokeWidth="2" /><path d="M22 10 v6 M22 28 v6 M10 22 h6 M28 22 h6" stroke="#e8dfc0" strokeWidth="2" /></>,
        course_canning: <><rect x="14" y="14" width="16" height="20" rx="3" fill="#e8dfc0" fillOpacity="0.3" stroke="#e8dfc0" strokeWidth="1.5" /><rect x="14" y="11" width="16" height="4" fill="#c8a040" /><circle cx="22" cy="25" r="4" fill="#c0392b" /></>,
      } as Record<string, ReactNode>)[id];
      return g(<><rect x="6" y="6" width="32" height="32" rx="3" fill="#3a4a6a" stroke="#1a2438" />{sym}<rect x="9" y="33" width="26" height="2" fill="#e8dfc0" opacity="0.6" /></>);
    }
    default: { const art = shopIconArt(id); return art ? g(art) : box('#555'); }
  }
}

/** Under a phone-ish width the order panel drops below the shelves. */
function useNarrow(): boolean {
  const [n, setN] = useState(() => typeof window !== 'undefined' && window.innerWidth < 760);
  useEffect(() => { const f = () => setN(window.innerWidth < 760); window.addEventListener('resize', f); return () => window.removeEventListener('resize', f); }, []);
  return n;
}

/** The shop & money window. */
export function ShopWindow() {
  const g = useGameStore();
  const game = g.game;
  const held = decisionPending(game);
  // a decision card arrived: the Shop closes (the card sits above every window, so an open Shop would look blocked)
  useEffect(() => { if (held) useGameStore.getState().openShop(false); }, [held]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') useGameStore.getState().openShop(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const need = plansNeed(game), needTabs = shelvesNeeding(need);
  const needLines = plansNeedLines(game);
  const [tab, setTab] = useState<Tab>(() => (TABS.find(([id]) => id === g.shopTab)?.[0] ?? TABS.map(([id]) => id).find(id => id in needTabs) ?? 'build'));
  const [cart, setCart] = useState<Partial<Record<MaterialId, number>>>({});
  const [foodCart, setFoodCart] = useState<Partial<Record<FoodItemId, number>>>({});
  const [msg, setMsg] = useState<string | null>(null);
  const [stay, setStay] = useState(true);
  const [missingOnly, setMissingOnly] = useState<Record<string, boolean>>({});
  const [note, setNote] = useState<{ title: string; added: string[]; skipped: Array<{ id: string; name: string; reason: string }> } | null>(null);
  const narrow = useNarrow();
  const [orderOpen, setOrderOpen] = useState(false);
  const { guard, node: guardNode } = useSpendGuard();
  const k = prices(game);
  const lines: OrderLine[] = [
    ...(Object.entries(cart) as Array<[MaterialId, number]>).filter(([, q]) => q > 0).map(([material, qty]) => ({ material, qty })),
    ...(Object.entries(foodCart) as Array<[FoodItemId, number]>).filter(([, n]) => n > 0).map(([id, n]) => foodLine(id, n)),
  ];
  const addFood = (id: FoodItemId, d: number) => setFoodCart(c => ({ ...c, [id]: Math.max(0, (c[id] ?? 0) + d) }));
  const [fetchIt, setFetchIt] = useState(false);
  const quote = lines.length ? tripQuote(game, lines, { fetch: fetchIt }) : null;
  const total = lines.length ? orderCost(lines, k) - (quote?.mode === 'fetch' ? DELIVERY_FEE : 0) : 0;
  const why = lines.length ? orderProblem(game, lines) : 'empty';
  const pay = payWith(game);
  const onWay = game.orders.filter(o => o.status === 'ordered');
  const hh = householdOf(game);
  // a single or a per-person good stops at the sensible maximum; the plans can still ask for more (a second greenhouse)
  const room = (m: MaterialId) => Math.max(headroom(game, m, 0, hh), need[m] ?? 0);
  const add = (m: MaterialId, d: number) => setCart(c => ({ ...c, [m]: Math.min(room(m), Math.max(0, (c[m] ?? 0) + d)) }));
  const isShelf = tab in SHELVES;
  const tabPlan: QuickPlan | null = isShelf ? planQuickBuy(game, cart, foodCart, { ids: tabIds(tab as ShelfTab), stayInBudget: stay, foodDays: tab === 'food' ? 30 : 0 }) : null;
  const applyPlan = (plan: QuickPlan, title: string) => {
    setCart(c => { const n = { ...c }; for (const [id, q] of Object.entries(plan.add) as Array<[MaterialId, number]>) n[id] = (n[id] ?? 0) + q; return n; });
    setFoodCart(c => { const n = { ...c }; for (const [id, q] of Object.entries(plan.food) as Array<[FoodItemId, number]>) n[id] = (n[id] ?? 0) + q; return n; });
    const added = [...(Object.entries(plan.add) as Array<[MaterialId, number]>).map(([id, q]) => `${q} × ${MATERIALS[id].name}`), ...(Object.entries(plan.food) as Array<[FoodItemId, number]>).map(([id, q]) => `${q} × ${FOOD[id].name}`)];
    setNote({ title, added, skipped: plan.skipped });
  };
  const funds = fundsOf(game);
  const close = () => g.openShop(false);
  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(10,12,9,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 11, padding: 16 }} onClick={close}>
      <div onClick={e => e.stopPropagation()} style={{ background: C.bg, color: '#eee', borderRadius: 14, width: 1000, maxWidth: '100%', height: narrow ? '100%' : 640, maxHeight: '100%', display: 'flex', flexDirection: 'column', fontSize: 13, boxShadow: '0 20px 60px rgba(0,0,0,0.5)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '14px 20px 10px', borderBottom: `1px solid ${C.line}` }}>
          <div>
            <div style={{ fontSize: 19, fontWeight: 700 }}>Town & the mail-order catalog</div>
            <div style={{ color: C.dim, fontSize: 12 }}>Checking {usd(game.money)} · cash in the safe {usd(game.fin.cash)}{k > 1.02 ? ` · prices up ${Math.round((k - 1) * 100)}%` : ''}</div>
          </div>
          <button type="button" data-testid="shop-close" aria-label="Close the shop (Esc)" title="Close (Esc)" onClick={close} style={{ width: 28, height: 28, border: 0, borderRadius: 6, background: '#3a3d34', color: '#eee', cursor: 'pointer', fontSize: 14, lineHeight: 1, fontFamily: 'inherit' }}>✕</button>
        </div>
        <div style={{ display: 'flex', gap: 4, padding: '8px 16px', borderBottom: `1px solid ${C.line}`, flexWrap: 'wrap' }}>
          {TABS.map(([t, name]) => <button key={t} style={btn(tab === t)} onClick={() => { setTab(t); setMsg(null); }}>{name}{(needTabs as Record<string, number>)[t] ? <span style={{ marginLeft: 5, fontSize: 12, color: '#1c1d18', background: C.gold, borderRadius: 8, padding: '0 5px' }} title="Things the plans still lack are on this shelf">{(needTabs as Record<string, number>)[t]} needed</span> : null}</button>)}
        </div>
        {needLines.length > 0 && <div style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '7px 16px', borderBottom: `1px solid ${C.line}`, background: 'rgba(216,201,160,0.08)', flexWrap: 'wrap' }}>
          <span style={{ flex: 1, minWidth: 200 }} title={`The plans still lack: ${billText(Object.fromEntries(needLines.map(l => [l.material, l.qty])))}. Marked "need" below.`}>Plans are short <b>{needLines.length}</b> material{needLines.length > 1 ? 's' : ''}</span>
          <button style={btn()} onClick={() => setCart(c => { const n = { ...c }; for (const l of needLines) n[l.material] = Math.max(n[l.material] ?? 0, l.qty); return n; })}>Add them to the order</button>
          <button style={btn(true, !!orderProblem(game, needLines))} disabled={!!orderProblem(game, needLines)} onClick={() => guard(orderCost(needLines, k), () => { if (g.order(needLines)) setMsg(null); })}>Order what the plans need (~{usdShort(orderCost(needLines, k))}, leaves {usdShort(game.money - orderCost(needLines, k))})</button>
        </div>}
        <div style={{ display: 'flex', flex: 1, minHeight: 0, flexDirection: narrow ? 'column' : 'row' }}>
          <div style={{ flex: 1, overflowY: 'auto', padding: 14, minHeight: narrow ? 120 : undefined }}>
            {tabPlan && <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 8 }}>
              <button style={btn(tabPlan.addedCost > 0, tabPlan.addedCost <= 0)} disabled={tabPlan.addedCost <= 0} title="Adds only the shortfall: singles you lack, per-person goods up to the headcount, consumables up to a 30-day stock. Anything over your budget, not for sale or a choice for you to make is skipped and listed on the right." onClick={() => applyPlan(tabPlan, "Add everything I'm missing")}>{tabPlan.addedCost > 0 ? `Add everything I'm missing (~${usdShort(tabPlan.addedCost)})` : 'Nothing missing here'}</button>
              <label style={{ display: 'flex', gap: 4, alignItems: 'center', color: C.dim, fontSize: 12 }}><input type="checkbox" checked={!!missingOnly[tab]} onChange={e => setMissingOnly(m => ({ ...m, [tab]: e.target.checked }))} />Show missing only</label>
            </div>}
            {tabPlan && readinessLine(game) && <div data-testid="shop-untrained" title="Money buys the goods, not the skill. See Projects, Practice runs, for the fixes." style={{ color: C.dim, fontSize: 12, marginBottom: 8 }}>{readinessLine(game)}. A kit with nobody trained to use it is not ready yet.</div>}
            {tab !== 'metals' && tab !== 'money' && tab !== 'guns' && tab !== 'tools' && <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 8 }}>
              {tab === 'food' && <FoodShelves game={game} k={k} cart={foodCart} add={addFood} />}
              {(SHELVES as Record<string, MaterialId[]>)[tab].filter(m => MATERIALS[m].price !== null && !(missingOnly[tab] && ruleOf(m).kind !== 'stack' && headroom(game, m, 0, hh) === 0 && !(need[m] ?? 0))).slice().sort((a, b) => Number((need[b] ?? 0) > 0) - Number((need[a] ?? 0) > 0)).map(m => (
                <div key={m} style={{ background: C.card, border: `1px solid ${cart[m] || (need[m] ?? 0) > 0 ? C.gold : C.line}`, borderRadius: 10, padding: 10, display: 'flex', gap: 10 }}>
                  <Icon id={m} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6 }}><b>{MATERIALS[m].name}{(() => { const ol = ownedLabel(game, m, hh); return ol ? <span title={ruleOf(m).kind === 'single' ? 'You have one already (in the stockpile, on order or built); you would never need a second.' : 'What the household needs: you have this many already, counting what is on order.'} style={{ marginLeft: 6, fontSize: 12, fontWeight: 600, color: ol.owned ? '#1c1d18' : C.dim, background: ol.owned ? C.good : 'rgba(255,255,255,0.1)', borderRadius: 8, padding: '0 6px' }}>{ol.text}</span> : null; })()}</b><span style={{ color: C.gold }}>{usd((MATERIALS[m].price ?? 0) * k)}</span></div>
                    <div title={MATERIALS[m].unit} style={{ fontSize: 12, color: C.dim, lineHeight: 1.3, margin: '2px 0 6px', display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{MATERIALS[m].unit}</div>
                    {(() => { const kn = kitNote(game, m); return kn ? <div style={{ fontSize: 12, margin: '-2px 0 5px', color: kn.urgent ? '#e0b050' : C.good }}>{kn.text}</div> : null; })()}
                    {(need[m] ?? 0) > 0 && <div style={{ fontSize: 12, margin: '-2px 0 5px' }}><span title={`The plans lack ${need[m]}`} style={{ color: '#1c1d18', background: C.gold, borderRadius: 8, padding: '0 6px', fontWeight: 600 }}>need {need[m]}</span> <button style={{ ...btn(), padding: '0 6px', fontSize: 12 }} onClick={() => setCart(c => ({ ...c, [m]: Math.max(c[m] ?? 0, need[m]!) }))}>add {need[m]}</button></div>}
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <button style={btn()} onClick={() => add(m, -1)}>−</button>
                      <span style={{ minWidth: 22, textAlign: 'center', fontVariantNumeric: 'tabular-nums' }}>{cart[m] ?? 0}</span>
                      <button style={btn(false, (cart[m] ?? 0) >= room(m))} disabled={(cart[m] ?? 0) >= room(m)} title={(cart[m] ?? 0) >= room(m) ? (ruleOf(m).kind === 'single' ? 'You already have one.' : 'You have enough for everyone.') : undefined} onClick={() => add(m, 1)}>+</button>
                      <span style={{ fontSize: 12, color: C.dim, marginLeft: 'auto' }}>have {Math.floor(game.stock[m])}</span>
                    </div>
                    {(() => { const f = shortfall(game, m, cart[m] ?? 0, 30, hh); return f > 0 && ruleOf(m).kind !== 'single' ? <button style={{ ...btn(), marginTop: 5, fontSize: 12, padding: '2px 8px' }} title="Top up to the recommended stock for this household (30 days)" onClick={() => setCart(c => ({ ...c, [m]: (c[m] ?? 0) + f }))}>Fill to recommended (+{f})</button> : null; })()}
                  </div>
                </div>
              ))}
            </div>}
            {tab === 'tools' && <ToolShop onMsg={setMsg} />}
            {tab === 'guns' && <Guns onMsg={setMsg} />}
            {tab === 'metals' && <Metals onMsg={setMsg} />}
            {tab === 'money' && <Money onMsg={setMsg} />}
            {msg && <div style={{ color: C.bad, marginTop: 10 }}>{msg}</div>}
          </div>
          {narrow && !orderOpen && tab !== 'metals' && tab !== 'money' && tab !== 'guns' && tab !== 'tools' && <div style={{ borderTop: `1px solid ${C.line}`, padding: '8px 14px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}><span>Order: {lines.length} line{lines.length === 1 ? '' : 's'}{lines.length > 0 ? ` · ${usd(total)}` : ''}</span><button style={btn(true)} onClick={() => setOrderOpen(true)}>Order &amp; kits</button></div>}
          {(!narrow || orderOpen) && tab !== 'metals' && tab !== 'money' && tab !== 'guns' && tab !== 'tools' && <div style={{ width: narrow ? undefined : 250, maxHeight: narrow ? '70%' : undefined, overflowY: narrow ? 'auto' : undefined, borderLeft: narrow ? undefined : `1px solid ${C.line}`, borderTop: narrow ? `1px solid ${C.line}` : undefined, padding: 14, display: 'flex', flexDirection: 'column', gap: 6 }}>
            {narrow && <button style={{ ...btn(), alignSelf: 'flex-end' }} onClick={() => setOrderOpen(false)}>Hide order</button>}
            <Group id="shop.kits" title="Complete kits" extra={stay ? 'within budget' : 'no budget cap'}>
              <label style={{ display: 'flex', gap: 5, alignItems: 'center', color: C.dim, fontSize: 12 }} title="Leaves your living reserve (the same one the spend guard watches) untouched. Off: kits may spend down to the last dollar, and the spend guard still asks before you place the order."><input type="checkbox" checked={stay} onChange={e => setStay(e.target.checked)} />Stay within budget</label>
              {PRESETS.map(pr => { const pl = planPreset(game, pr, cart, foodCart, stay); const nothing = pl.addedCost <= 0; return <button key={pr.id} style={{ ...btn(false, nothing), textAlign: 'left', fontSize: 12, padding: '3px 8px', display: 'flex', justifyContent: 'space-between', gap: 6 }} disabled={nothing} title={pr.text} onClick={() => applyPlan(pl, pr.name)}><span>{pr.name}</span><span style={{ color: C.dim }}>{nothing ? 'have it' : `~${usdShort(pl.addedCost)}`}</span></button>; })}
              {note && <div style={{ fontSize: 12, color: C.dim, lineHeight: 1.35, borderTop: `1px solid ${C.line}`, paddingTop: 4 }}>
                <div><b style={{ color: '#eee' }}>{note.title}:</b> {note.added.length ? `added ${note.added.length} line${note.added.length > 1 ? 's' : ''}.` : 'nothing to add.'}</div>
                {note.skipped.length > 0 && <details><summary style={{ cursor: 'pointer' }}>Skipped {note.skipped.length}</summary>{note.skipped.slice(0, 12).map(s => <div key={s.id}>{s.name}: {s.reason}</div>)}{note.skipped.length > 12 && <div>and {note.skipped.length - 12} more</div>}</details>}
              </div>}
            </Group>
            <b>The order</b>
            {!lines.length && <div style={{ color: C.dim }}>Nothing yet.</div>}
            <div style={{ flex: 1, overflowY: 'auto', minHeight: narrow ? undefined : 40 }}>
              {lines.map(l => <div key={l.food ?? l.material} style={{ display: 'flex', justifyContent: 'space-between', gap: 6, padding: '2px 0' }}><span>{l.food ? `${l.n} × ${FOOD[l.food].name}` : `${l.qty} × ${MATERIALS[l.material].name}`}</span><span style={{ color: C.dim }}>{usd((l.food ? (FOOD[l.food].price ?? 0) * (l.n ?? 0) : (MATERIALS[l.material].price ?? 0) * l.qty) * k)}</span></div>)}
            </div>
            {lines.length > 0 && <div style={{ borderTop: `1px solid ${C.line}`, paddingTop: 6 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>{quote?.mode === 'fetch' ? 'Total, you fetch it' : 'Total, delivered'}</span><b>{usd(total)}</b></div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: funds - total < 0 ? C.bad : C.dim }}><span>Left after the order</span><span>{usd(funds - total)}</span></div>
              {quote && <div data-testid="trip-line" style={{ fontSize: 12, color: C.dim, marginTop: 4 }}>{tripLine(quote)}</div>}
              {quote && payWith(game) && <label style={{ display: 'flex', gap: 4, alignItems: 'center', fontSize: 12, color: C.dim, marginTop: 3 }} title="Skip the delivery fee and the truck: you drive to town (or walk) and bring it home. It costs the family's time and some fuel."><input type="checkbox" checked={fetchIt} onChange={e => setFetchIt(e.target.checked)} />I will fetch it myself</label>}
            </div>}
            {onWay.length > 0 && <div style={{ borderTop: `1px solid ${C.line}`, paddingTop: 6, fontSize: 12 }} title="Orders already paid for; they arrive on their own">
              <b>On the way</b>
              {onWay.map(o => <div key={o.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 6, color: C.dim }}><span>{o.lines.length} item{o.lines.length > 1 ? 's' : ''} · {usd(o.cost)}</span><span>{o.dueAt - game.clock.t < 1 ? 'today' : `in ${Math.ceil(o.dueAt - game.clock.t)} d`}</span></div>)}
            </div>}
            <div style={{ fontSize: 12, color: C.dim }}>{pay === 'cash' ? 'The banks are shut: paying cash from the safe.' : pay === 'bank' ? `From checking.${quote?.mode === 'fetch' ? '' : ` The truck comes in about ${pluralize(2 + Math.floor(game.site.miles / 15), 'day')}.`}` : 'Nobody is delivering now.'}</div>
            <button style={{ ...btn(true, !!why), padding: '7px 10px', fontWeight: 600 }} disabled={!!why} onClick={() => guard(total, () => { if (g.order(lines, { fetch: fetchIt })) { setCart({}); setFoodCart({}); setNote(null); } })}>
              {why === 'cannot_afford' ? 'Not enough money' : why === 'no_deliveries' ? 'No deliveries' : 'Place the order'}
            </button>
            {lines.length > 0 && <button style={btn()} onClick={() => { setCart({}); setFoodCart({}); setNote(null); }}>Clear order</button>}
            {guardNode}
          </div>}
        </div>
      </div>
    </div>
  );
}

function Metals({ onMsg }: { onMsg: (m: string | null) => void }) {
  const g = useGameStore(), game = g.game, f = game.fin;
  const [qty, setQty] = useState<Partial<Record<MetalKind, number>>>({});
  const [where, setWhere] = useState<Where>('safe');
  const open = dealerOpen(game);
  const run = (op: Parameters<typeof g.money>[0]) => onMsg(g.money(op));
  return <>
    <div style={{ display: 'flex', gap: 18, marginBottom: 10, flexWrap: 'wrap' }}>
      <span>Gold <b>{usd(f.spot.gold)}</b>/oz</span><span>Silver <b>{usd(f.spot.silver)}</b>/oz</span>
      <span style={{ color: C.dim }}>You hold {usd(metalsValue(game))} at spot</span>
      <span style={{ marginLeft: 'auto', display: 'flex', gap: 4, alignItems: 'center' }}>
        <span style={{ color: C.dim }}>Keep it</span>
        {(['safe', 'buried', 'bank'] as Where[]).map(w => <button key={w} style={btn(where === w)} onClick={() => setWhere(w)}>{w === 'safe' ? 'in the safe' : w === 'buried' ? 'buried' : 'at the bank'}</button>)}
      </span>
    </div>
    {!open && <div style={{ color: C.bad, marginBottom: 8 }}>No dealer is shipping or buying now. What you hold is for trading.</div>}
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 8 }}>
      {METAL_KINDS.map(m => {
        const held = f.holdings.filter(h => h.kind === m), n = qty[m] ?? 1;
        return <div key={m} style={{ background: C.card, border: `1px solid ${C.line}`, borderRadius: 10, padding: 10, display: 'flex', gap: 10 }}>
          <Icon id={m} />
          <div style={{ flex: 1 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}><b>{METALS[m].name}</b><span style={{ color: C.gold }}>{usd(buyPrice(game, m))}</span></div>
            <div style={{ fontSize: 12, color: C.dim }}>{METALS[m].unit} · {Math.round(METALS[m].premium * 100)}% over spot · buys back at {usd(sellPrice(game, m))}</div>
            <div style={{ fontSize: 12, margin: '3px 0' }}>{held.length ? held.map(h => `${h.units} ${WHERE_NAME[h.where]}`).join(' · ') : <span style={{ color: C.dim }}>none held</span>}</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
              <button style={btn()} onClick={() => setQty({ ...qty, [m]: Math.max(1, n - 1) })}>−</button>
              <span style={{ minWidth: 20, textAlign: 'center' }}>{n}</span>
              <button style={btn()} onClick={() => setQty({ ...qty, [m]: n + 1 })}>+</button>
              <button style={btn(open, !open)} disabled={!open} onClick={() => run(d => buyMetal(d, m, n, where))}>Buy</button>
              <button style={btn(false, !open)} disabled={!open} onClick={() => run(d => sellMetal(d, m, n))}>Sell</button>
            </div>
            {held.filter(h => h.where !== where).map(h => <button key={h.where} style={{ ...btn(), marginTop: 4, fontSize: 12 }} onClick={() => run(d => moveMetal(d, m, h.where, where, h.units))}>Move {h.units} {WHERE_NAME[h.where]} → {WHERE_NAME[where]}</button>)}
          </div>
        </div>;
      })}
    </div>
    <div style={{ fontSize: 12, color: C.dim, marginTop: 10, lineHeight: 1.4 }}>Dealers ship insured in about a week. Buys of $10,000 or more go on the dealer's books. A safe-deposit box costs ${150} a year and is out of reach while the bank is shut. Buried metal is safe from looters, but you have to dig it up to sell or trade it.</div>
  </>;
}

function Money({ onMsg }: { onMsg: (m: string | null) => void }) {
  const g = useGameStore(), game = g.game, f = game.fin;
  const [from, setFrom] = useState<Account>('checking'), [to, setTo] = useState<Account>('savings'), [amt, setAmt] = useState(10_000);
  const open = banksOpen(game);
  const acct: Array<[Account | 'metals', string, number, string]> = [
    ['checking', 'Checking', game.money, 'bills, orders, crews'],
    ['savings', 'Savings', f.savings, '4% a year'],
    ['brokerage', 'Brokerage (index fund)', f.brokerage, 'grows, swings, crashes'],
    ['cash', 'Cash in the safe', f.cash, 'spends when the banks don\'t'],
    ['metals', 'Gold & silver', metalsValue(game), 'at spot'],
  ];
  const sel = (v: Account, set: (a: Account) => void) => <select value={v} onChange={e => set(e.target.value as Account)} style={{ background: '#2a2c26', color: '#eee', border: `1px solid ${C.line}`, borderRadius: 6, padding: '3px 6px' }}>{(['checking', 'savings', 'brokerage', 'cash'] as Account[]).map(a => <option key={a} value={a}>{a}</option>)}</select>;
  return <>
    <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', rowGap: 6, columnGap: 16, maxWidth: 520 }}>
      {acct.map(([id, name, v, note]) => [
        <span key={id + 'n'}>{name} <span style={{ color: C.dim, fontSize: 12 }}>· {note}</span></span>,
        <b key={id + 'v'} style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{usd(v)}</b>,
      ])}
      <span style={{ borderTop: `1px solid ${C.line}`, paddingTop: 6 }}>Net worth</span><b style={{ borderTop: `1px solid ${C.line}`, paddingTop: 6, textAlign: 'right' }}>{usd(netWorth(game))}</b>
    </div>
    <div style={{ marginTop: 16, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
      <span>Move</span>
      <input type="number" value={amt} step={1000} min={0} onChange={e => setAmt(Math.max(0, Number(e.target.value)))} style={{ width: 110, background: '#2a2c26', color: '#eee', border: `1px solid ${C.line}`, borderRadius: 6, padding: '3px 6px' }} />
      <span>from</span>{sel(from, setFrom)}<span>to</span>{sel(to, setTo)}
      <button style={btn(open, !open)} disabled={!open} onClick={() => onMsg(g.money(d => transfer(d, from, to, amt)))}>Move it</button>
    </div>
    {!open && <div style={{ color: C.bad, marginTop: 8 }}>The banks are shut: checking, savings and the brokerage account are frozen.</div>}
    {(f.debt?.owed ?? 0) > 0.5 && (() => {
      const d = f.debt!;
      const stage = { none: '', card: 'on the card, current', late: `late: ${d.missed} statement${d.missed > 1 ? 's' : ''} missed (charged off at ${CHARGE_OFF})`, collections: `in collections (a judgment after ${JUDGMENT} missed)`, judgment: `judgment: a $${d.lien.toLocaleString('en-US')} lien on the land, wages garnished 25%` }[d.stage];
      return <div style={{ marginTop: 16, maxWidth: 520 }}>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', rowGap: 4, columnGap: 16 }}>
          <span>Owed <span style={{ color: C.dim, fontSize: 12 }}>· {Math.round(CARD_APR * 100)}% APR, {stage}</span></span><b style={{ textAlign: 'right', color: C.bad }}>{usd(d.owed)}</b>
          <span style={{ color: C.dim }}>Minimum due each month</span><span style={{ textAlign: 'right' }}>{usd(minimumDue(d.owed))}</span>
          <span style={{ color: C.dim }}>Interest and fees so far</span><span style={{ textAlign: 'right' }}>{usd(d.interest)}</span>
        </div>
        <button style={{ ...btn(open && game.money > 0, !open || game.money <= 0), marginTop: 6 }} disabled={!open || game.money <= 0} onClick={() => onMsg(g.money(x => payDebt(x, x.money)))}>Pay it down from checking</button>
        <div style={{ fontSize: 12, color: C.dim, marginTop: 6, lineHeight: 1.4 }}>{open ? 'A bill checking can\'t cover goes on the card. Each statement is paid from checking as far as it goes; short of the minimum it\'s late, six months behind it goes to collections, a year after that the collector gets a lien on the land.' : 'The banks are gone, and nobody is collecting.'}</div>
      </div>;
    })()}
    <div style={{ fontSize: 12, color: C.dim, marginTop: 12, lineHeight: 1.4 }}>Cash withdrawals over $10,000 are reported. Savings and checking are insured to $250,000; past that, a bank that fails for good can take a cut. Markets fall when the disaster hits. Metals climb as trust in money goes.</div>
  </>;
}

function Guns({ onMsg }: { onMsg: (m: string | null) => void }) {
  const g = useGameStore(), game = g.game, a = game.armory;
  const open = shopOpen(game), k = gunPrices(game);
  const run = (op: Parameters<typeof g.money>[0]) => onMsg(g.money(op));
  const icon = (m: GunModel) => m.look ?? (['pistol', 'revolver'].includes(m.type) ? 'handgun' : m.type === 'pump' ? 'shotgun' : 'rifle');
  const wait = (readyAt: number) => Math.max(0, Math.ceil(readyAt - game.clock.t));
  const owned = (id: string) => a.guns.filter(x => x.model === id).length + a.pending.filter(x => x.model === id).length;
  return <>
    <div style={{ color: open ? C.dim : C.bad, marginBottom: 8 }}>{open ? `The gun shop in town: a background check at the counter${game.site.region === 'pnw' ? ', and the state\'s 10-business-day wait' : ''}. Every sale goes on the shop's records.${k > 1.05 ? ` Panic buying: prices up ${Math.round((k - 1) * 100)}%, ammo limited to ${ammoLimit(game)} boxes.` : ''}` : 'The gun shop is shut. Guns and ammo come by trade now.'}</div>
    {(['hunting', 'handgun', 'semi', 'nfa'] as GunGroup[]).map(grp => <div key={grp}>
      <div style={{ fontWeight: 600, margin: '12px 0 4px' }}>{GUN_GROUP[grp]}</div>
      {grp === 'nfa' && <div style={{ fontSize: 12, color: C.dim, marginBottom: 6, lineHeight: 1.4 }}>Full auto. Only machine guns registered before May 1986 can be sold to a civilian, so they go at collector prices. Pay the dealer, send ATF Form 4 with fingerprints and a ${NFA_STAMP} tax stamp, and wait four to nine months. At the gate they hit harder and burn three times the ammo.</div>}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(250px, 1fr))', gap: 8 }}>
      {GUNS.filter(m => !m.contraband && groupOf(m) === grp).map(m => { const ban = stateBan(game, m); return <div key={m.id} style={{ background: C.card, border: `1px solid ${C.line}`, borderRadius: 10, padding: 10, display: 'flex', gap: 10, opacity: ban ? 0.55 : 1 }}>
        <Icon id={icon(m)} />
        <div style={{ flex: 1 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6 }}><b>{m.name}</b><span style={{ color: C.gold }}>{usd(m.price * k)}</span></div>
          <div style={{ fontSize: 12, color: C.dim, lineHeight: 1.3, margin: '2px 0 5px' }}>{CALIBER[m.cal].name} · holds {m.capacity} · {m.blurb}</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <button style={btn(open && !ban, !open || !!ban)} disabled={!open || !!ban} onClick={() => run(d => buyGun(d, m.id))}>{m.nfa ? 'Buy + Form 4' : 'Buy'}</button>
            {ban && <span style={{ fontSize: 12, color: C.bad }}>{ban}</span>}
            {owned(m.id) > 0 && <span style={{ fontSize: 12, color: C.dim }}>own {owned(m.id)}</span>}
          </div>
        </div>
      </div>; })}
      </div>
    </div>)}
    {a.pending.length > 0 && <div style={{ marginTop: 10 }}>{a.pending.map((p, i) => <div key={i} style={{ fontSize: 12, color: C.dim }}>{GUN[p.model].name}: {p.form4 ? (wait(p.readyAt) > 0 ? `Form 4 pending at the ATF, about ${Math.ceil(wait(p.readyAt) / 30)} month${wait(p.readyAt) > 45 ? 's' : ''} more` : 'approved: waiting at the dealer for the shop to open') : `ready in ${pluralize(wait(p.readyAt), 'day')}`}</div>)}</div>}
    <div style={{ fontWeight: 600, margin: '14px 0 6px' }}>Ammunition</div>
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 8 }}>
      {CALIBERS.map((c: Caliber) => <div key={c} style={{ background: C.card, border: `1px solid ${C.line}`, borderRadius: 10, padding: 8, display: 'flex', gap: 8, alignItems: 'center' }}>
        <Icon id="ammo" />
        <div style={{ flex: 1 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}><b>{CALIBER[c].name}</b><span style={{ color: C.gold }}>{usd(CALIBER[c].price * ammoPrices(game))}</span></div>
          <div style={{ fontSize: 12, color: C.dim }}>box of {CALIBER[c].box} · have {a.ammo[c] ?? 0}</div>
          <div style={{ display: 'flex', gap: 4, marginTop: 3 }}>{[1, 4].map(n => <button key={n} style={btn(false, !open)} disabled={!open} onClick={() => run(d => buyAmmo(d, c, n))}>+{n}</button>)}</div>
        </div>
      </div>)}
    </div>
    <div style={{ fontWeight: 600, margin: '14px 0 6px' }}>Your guns</div>
    {!a.guns.length && <div style={{ color: C.dim }}>None yet.</div>}
    {a.guns.map(x => <div key={x.id} style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '3px 0', borderBottom: `1px solid ${C.line}` }}>
      <span style={{ flex: 1 }}>{GUN[x.model].name} <span style={{ color: C.dim, fontSize: 12 }}>· {CALIBER[GUN[x.model].cal].name} · {x.fired} rounds fired · <span style={{ color: x.condition < 0.5 ? C.bad : C.dim }}>{x.condition < 0.5 ? 'needs cleaning' : x.condition < 0.8 ? 'fair' : 'good'}</span> · {x.carrier ? `carried by ${game.people.find(p => p.id === x.carrier)?.first}` : x.where === 'safe' ? 'in the safe' : 'in the house'}</span></span>
      <select value={x.carrier ?? ''} onChange={e => run(d => { issue(d, x.id, e.target.value || null); return null; })} style={{ background: '#2a2c26', color: '#eee', border: `1px solid ${C.line}`, borderRadius: 6, padding: '2px 4px' }}>
        <option value="">{game.stock.gun_safe >= 1 ? 'in the safe' : 'not carried'}</option>
        {game.people.filter((p, i) => game.personState[i]?.needs.died == null && (!p.kid || p.age >= 15)).map(p => <option key={p.id} value={p.id}>{p.first}</option>)}
      </select>
    </div>)}
    {a.guns.length > 0 && game.stock.gun_safe < 1 && game.people.some(p => p.kid && p.age < 13) && <div style={{ color: C.bad, marginTop: 6 }}>No gun safe, and little kids in the house. Get a safe (Fuel & tools).</div>}
    <div style={{ fontWeight: 600, margin: '14px 0 6px' }}>Who can shoot</div>
    {game.people.filter((p, i) => game.personState[i]?.needs.died == null && (!p.kid || p.age >= 10)).map(p => {
      const sk = skillOf(game, p.id);
      return <div key={p.id} style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '3px 0' }}>
        <span style={{ width: 120 }}>{p.first}, {p.age}</span>
        <div style={{ width: 120, height: 5, background: '#333', borderRadius: 3 }}><div style={{ width: `${sk * 10}%`, height: '100%', background: '#c9b27a', borderRadius: 3 }} /></div>
        <span style={{ color: C.dim, fontSize: 12, width: 30 }}>{sk.toFixed(1)}</span>
        <button style={btn(false, !open)} disabled={!open} title={`A weekend class in town: $${CLASS_USD}`} onClick={() => run(d => takeClass(d, p.id))}>Class ${CLASS_USD}</button>
        <button style={btn()} title="100 rounds at the range" onClick={() => run(d => practice(d, p.id))}>Practice</button>
      </div>;
    })}
    <BlackMarket onMsg={onMsg} />
  </>;
}

function BlackMarket({ onMsg }: { onMsg: (m: string | null) => void }) {
  const g = useGameStore(), game = g.game, b = peekBm(game), after = lawless(game);
  const run = (op: Parameters<typeof g.money>[0]) => onMsg(g.money(op));
  const pct = (x: number) => `${Math.round(x * 100)}%`;
  return <>
    <div style={{ fontWeight: 600, margin: '16px 0 4px' }}>Black market</div>
    <div style={{ fontSize: 12, color: C.bad, marginBottom: 6, lineHeight: 1.4 }}>{after ? 'No law to speak of now: traders deal in gold and silver, and some of them cheat.' : 'Illegal: owning these is a federal felony. A sting means seizure, a heavy fine, lawyers and an investigation. Cash only, from the safe.'}</div>
    {!after && !b.contact && <button style={btn(true)} onClick={() => run(d => findContact(d))}>Find a contact (${INTRO_CASH.toLocaleString('en-US')}+ cash on hand)</button>}
    {!after && heatNow(game) > 0.1 && <div style={{ fontSize: 12, color: C.bad, margin: '4px 0' }}>Under investigation: any deal is far riskier.</div>}
    {canTrade(game) && <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(250px, 1fr))', gap: 8, marginTop: 6 }}>
      {offers(game).map(o => { const rk = risk(game, o); return <div key={o.id} style={{ background: C.card, border: `1px solid ${C.line}`, borderRadius: 10, padding: 10 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6 }}><b>{o.name}</b><span style={{ color: C.gold }}>{usd(priceOfOffer(game, o))}{after ? ' in metal' : ''}</span></div>
        <div style={{ fontSize: 12, color: C.bad, margin: '3px 0 5px' }}>{after ? '' : `sting ${pct(rk.sting)} · `}scam {pct(rk.scam)}{b.cleanDeals ? ` · ${b.cleanDeals} clean deal${b.cleanDeals > 1 ? 's' : ''}` : ''}</div>
        <button style={btn()} onClick={() => run(d => { const r = buyOffer(d, o.id); return typeof r === 'string' ? r : r.result === 'ok' ? null : r.result === 'scam' ? 'scammed: the money is gone' : `a sting: seized, fined $${(r.fine ?? 0).toLocaleString('en-US')}`; })}>Buy</button>
      </div>; })}
    </div>}
  </>;
}

const SHELF_NAME: Record<keyof typeof SHOP_FOOD, string> = { long: 'Long-term storage (decades)', bulk: 'Bulk & pantry', cans: 'Cans & cases', freezer: 'Freezer' };
const keepsFor = (d: number) => !isFinite(d) ? 'keeps forever' : d >= 730 ? `keeps ${Math.round(d / 365)} yr` : `keeps ${Math.round(d / 30)} mo`;

/** The food tab: itemized cards on their shelves, and kits sized to the household. */
function FoodShelves({ game, k, cart, add }: { game: GameState; k: number; cart: Partial<Record<FoodItemId, number>>; add: (id: FoodItemId, d: number) => void }) {
  const need = game.people.reduce((a, p, i) => a + (game.personState[i]?.needs?.died == null ? needOf(p) : 0), 0);
  const have = new Map(pantryRows(game, need).map(r => [r.id, r.units]));
  const card = (id: FoodItemId) => {
    const it = FOOD[id];
    return <div key={id} style={{ background: C.card, border: `1px solid ${cart[id] ? C.gold : C.line}`, borderRadius: 10, padding: 10, display: 'flex', gap: 10 }}>
      <Icon id={`f:${it.prop}`} tint={it.color} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6 }}><b>{it.name}</b><span style={{ color: C.gold }}>{usd((it.price ?? 0) * k)}</span></div>
        <div style={{ fontSize: 12, color: C.dim, lineHeight: 1.3, margin: '2px 0 6px' }}>{it.unit} · {it.kcal > 0 ? `${caloriesShort(it.kcal)}${need > 0 ? `, ${pluralize((it.kcal / need).toFixed(it.kcal / need >= 10 ? 0 : 1), 'day')}` : ''}` : 'no calories'} · {keepsFor(lifeDays(game, id))}</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button style={btn()} onClick={() => add(id, -1)}>−</button>
          <span style={{ minWidth: 22, textAlign: 'center', fontVariantNumeric: 'tabular-nums' }}>{cart[id] ?? 0}</span>
          <button style={btn()} onClick={() => add(id, 1)}>+</button>
          <span style={{ fontSize: 12, color: C.dim, marginLeft: 'auto' }}>have {Math.floor((have.get(id) ?? 0) + 1e-6)}</span>
        </div>
        {(() => { const f = foodRecommended(id, need, 30) - Math.floor((have.get(id) ?? 0) + 1e-6) - (cart[id] ?? 0); return f > 0 ? <button style={{ ...btn(), marginTop: 5, fontSize: 12, padding: '2px 8px' }} title="Top up to about 30 days of this in the basic pantry" onClick={() => add(id, f)}>Fill to recommended (+{f})</button> : null; })()}
      </div>
    </div>;
  };
  return <>
    <div style={{ gridColumn: '1 / -1', fontWeight: 600, marginTop: 2 }}>Kits for the household</div>
    {KITS.map(kit => {
      const units = kitUnits(kit, need);
      const cost = units.reduce((a, [id, n]) => a + (FOOD[id].price ?? 0) * n, 0);
      return <div key={kit.id} style={{ background: C.card, border: `1px solid ${C.line}`, borderRadius: 10, padding: 10, display: 'flex', gap: 10 }}>
        <Icon id="f:bucket" tint={0xb83a2a} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6 }}><b>{kit.name}</b><span style={{ color: C.gold }}>{usd(cost * k)}</span></div>
          <div style={{ fontSize: 12, color: C.dim, lineHeight: 1.3, margin: '2px 0 6px' }}>{kit.text} {pluralize(kit.days, 'day')} for {game.people.length}.</div>
          <button style={btn()} onClick={() => { for (const [id, n] of units) add(id, n); }}>Add to the order</button>
        </div>
      </div>;
    })}
    {(Object.keys(SHOP_FOOD) as Array<keyof typeof SHOP_FOOD>).map(sh => <Fragment key={sh}>
      <div style={{ gridColumn: '1 / -1', fontWeight: 600, marginTop: 6 }}>{SHELF_NAME[sh]}</div>
      {SHOP_FOOD[sh].map(card)}
    </Fragment>)}
    <div style={{ gridColumn: '1 / -1', fontWeight: 600, marginTop: 6 }}>Growing, preserving, hunting, livestock</div>
  </>;
}
