/* ==========================================================================
   진지팟 프로미넌스 II 위키 — Application Logic
   ========================================================================== */

const DB = {
  weapons: [],
  armors: [],
  trinkets: [],
  spellbooks: [],
  enchants: [],
  eyes: [],
  builds: [],
  bosses: [],
  systems: null,
  latecomer: null,
  icons: {},
  byId: { weapon: new Map(), armor: new Map(), trinket: new Map(), spellbook: new Map(), enchant: new Map(), eye: new Map(), boss: new Map() },
};

const STATE = {
  route: 'home',
  w: { q: '', cat: 'all', tier: 'all', build: 'all', sort: 'tier', limit: 60 },
  a: { q: '', cat: 'all', tier: 'all', build: 'all', sort: 'tier', limit: 60 },
  t: { q: '', slot: 'all', tier: 'all', build: 'all', sort: 'tier', limit: 60 },
  sb: { q: '', tier: 0 },
  e: { q: '', cat: 'all', chip: 'all', sort: 'tier', limit: 80 },
  b: { active: 'all' },
  bs: { q: '', act: 0, sort: 'act' },
  bookmarks: new Set(JSON.parse(localStorage.getItem('jpw_bookmarks') || '[]')),
  checkedEyes: new Set(JSON.parse(localStorage.getItem('jpw_eyes') || '[]')),
  checkedLc: new Set(JSON.parse(localStorage.getItem('jpw_latecomer') || '[]')),
  currentArticle: null,
};

const TIER_GRADES = [
  { id: 'all', label: '전체 티어', cls: '' },
  { id: 'S+', label: 'S+ 종결', cls: 't-sp' },
  { id: 'S', label: 'S 최상위', cls: 't-s' },
  { id: 'A', label: 'A 상위 실전', cls: 't-a' },
  { id: 'B', label: 'B 중반 주력', cls: 't-b' },
  { id: 'C', label: 'C 초반/입문', cls: 't-c' },
];

function tierCls(grade) {
  if (grade === 'S+') return 't-sp';
  if (grade === 'S') return 't-s';
  if (grade === 'A') return 't-a';
  if (grade === 'B') return 't-b';
  return 't-c';
}

function tierPill(grade, label, isLg = false) {
  const g = grade || 'B';
  return `<span class="tier-pill ${tierCls(g)}${isLg ? ' lg' : ''}">${esc(label || g)}</span>`;
}

function renderTierStrip(elId, pool, activeTier, onPick) {
  const host = $(elId);
  if (!host) return;
  host.innerHTML = TIER_GRADES.map((t) => {
    const cnt = t.id === 'all' ? pool.length : pool.filter((x) => x.tier_grade === t.id).length;
    return `<button class="tier-btn ${t.cls} ${activeTier === t.id ? 'active' : ''}" data-tg="${t.id}">${t.label} <span class="cnt">${cnt}</span></button>`;
  }).join('');
  host.querySelectorAll('.tier-btn').forEach((b) => (b.onclick = () => onPick(b.dataset.tg)));
}

function renderLoadMore(elId, shown, total, step, onMore, onAll) {
  const host = $(elId);
  if (!host) return;
  if (shown >= total) {
    host.innerHTML = '';
    return;
  }
  const rem = total - shown;
  const nextStep = Math.min(step, rem);
  host.innerHTML = `
    <div class="load-more-bar">
      <button class="load-more-btn" id="${elId}_more">+${nextStep}개 더 보기 (${shown} / ${total})</button>
      <button class="load-more-btn ghost" id="${elId}_all">전체 ${total}개 모두 보기</button>
    </div>`;
  $(`${elId}_more`).onclick = onMore;
  $(`${elId}_all`).onclick = onAll;
}

const $ = (id) => document.getElementById(id);
const esc = (s) =>
  String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

let toastTimer = null;
function showToast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2100);
}

function copyText(text, msg = '클립보드에 복사되었습니다.') {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(() => showToast(msg)).catch(() => prompt('복사할 내용:', text));
  } else {
    prompt('복사할 내용:', text);
  }
}

function saveBookmarks() {
  localStorage.setItem('jpw_bookmarks', JSON.stringify([...STATE.bookmarks]));
  $('cntBookmarks').textContent = STATE.bookmarks.size;
}

function saveEyes() {
  localStorage.setItem('jpw_eyes', JSON.stringify([...STATE.checkedEyes]));
  $('cntEyes').textContent = `${STATE.checkedEyes.size}/12`;
}

function saveLatecomer() {
  localStorage.setItem('jpw_latecomer', JSON.stringify([...STATE.checkedLc]));
  const total = (DB.latecomer?.phases || []).reduce((s, p) => s + p.steps.length, 0) || 16;
  if ($('cntLatecomer')) $('cntLatecomer').textContent = `${STATE.checkedLc.size}/${total}`;
}

function iconHtml(id, fallback = '◆', sizeCls = '') {
  const ic = DB.icons[id];
  if (ic && ic.src) {
    return `<div class="px-frame ${sizeCls}"><div class="px-img ${ic.tall ? 'tall' : 'square'}" style="background-image:url('${ic.src}')"></div></div>`;
  }
  return `<div class="px-frame ${sizeCls}"><span class="px-fallback">${fallback}</span></div>`;
}

/* ==================== Recipe Visual Renderer ==================== */
function renderSingleRecipe(rec, resultName) {
  if (!rec) return '';
  if (rec.type === 'shaped') {
    const cells = rec.grid
      .map((cell) =>
        cell
          ? `<div class="craft-slot" title="${esc(cell.id)}">${esc(cell.name)}</div>`
          : `<div class="craft-slot empty"></div>`
      )
      .join('');
    const mats = (rec.materials || [])
      .map((m) => `<span class="mat-pill">${esc(m.name)}<b>×${m.count}</b></span>`)
      .join('');
    return `
      <div class="recipe-box">
        <div class="recipe-head"><span>${esc(rec.label)}</span><span>생성 수량: ${rec.count}개</span></div>
        <div class="recipe-layout">
          <div class="craft-grid">${cells}</div>
          <div class="craft-arrow">→</div>
          <div class="craft-result">${esc(resultName)}${rec.count > 1 ? ` ×${rec.count}` : ''}</div>
        </div>
        <div class="mat-list">${mats}</div>
      </div>`;
  }
  if (rec.type === 'smithing') {
    return `
      <div class="recipe-box">
        <div class="recipe-head"><span>${esc(rec.label)}</span><span>업그레이드</span></div>
        <div class="smithing-row">
          <div class="smith-slot"><div class="smith-lbl">형판 (Template)</div><div class="smith-val">${esc(rec.template?.name || '-')}</div></div>
          <div class="craft-arrow">+</div>
          <div class="smith-slot"><div class="smith-lbl">기본 장비 (Base)</div><div class="smith-val">${esc(rec.base?.name || '-')}</div></div>
          <div class="craft-arrow">+</div>
          <div class="smith-slot"><div class="smith-lbl">추가 재료 (Addition)</div><div class="smith-val">${esc(rec.addition?.name || '-')}</div></div>
          <div class="craft-arrow">→</div>
          <div class="craft-result">${esc(resultName)}</div>
        </div>
      </div>`;
  }
  if (rec.type === 'zenith_infusion') {
    const qStr = rec.quanta_max > 0 ? `${rec.quanta_min}~${rec.quanta_max}%` : `${rec.quanta_min}% 이상`;
    return `
      <div class="recipe-box">
        <div class="recipe-head"><span>${esc(rec.label)}</span><span>생성 수량: ${rec.count}개</span></div>
        <div class="smithing-row">
          <div class="smith-slot"><div class="smith-lbl">투입 아이템</div><div class="smith-val">${esc(rec.input?.name || '-')}</div></div>
          <div class="smith-slot"><div class="smith-lbl">에테르나</div><div class="smith-val">${rec.eterna} 이상</div></div>
          <div class="smith-slot"><div class="smith-lbl">퀀타</div><div class="smith-val">${qStr}</div></div>
          <div class="smith-slot"><div class="smith-lbl">아르카나</div><div class="smith-val">${rec.arcana}% 이상</div></div>
          <div class="craft-arrow">→</div>
          <div class="craft-result">${esc(resultName)} ×${rec.count}</div>
        </div>
      </div>`;
  }
  // shapeless / smelting / cell_forge
  const mats = (rec.materials || [])
    .map((m) => `<span class="mat-pill">${esc(m.name)}<b>×${m.count}</b></span>`)
    .join('');
  return `
    <div class="recipe-box">
      <div class="recipe-head"><span>${esc(rec.label)}</span><span>생성 수량: ${rec.count}개${rec.time_sec ? ` · ${rec.time_sec}초` : ''}</span></div>
      <div class="mat-list" style="margin-top:0">${mats}</div>
    </div>`;
}

function renderDropsAndTradesTable(drops = [], trades = [], obtainFallback = '') {
  const rows = [];
  for (const t of trades) {
    const priceParts = t.prices.map((p) => `${p.name} ×${p.count}`);
    if (t.cinders > 0) priceParts.push(`잿불 ${t.cinders}`);
    const scope = t.is_full_set ? '4부위 풀세트 일괄 교환' : '단품 구매';
    rows.push(`
      <tr>
        <td><b>${esc(t.npc)}</b>${t.pos ? `<div style="font-size:0.74rem;color:var(--muted)">바즈 왕국 (${esc(t.pos)})</div>` : ''}</td>
        <td><span class="tag gold">${esc(priceParts.join(' + ') || '특수 교환')}</span></td>
        <td>${esc(scope)} · 조건: ${esc(t.cond)}</td>
      </tr>`);
  }
  for (const d of drops) {
    rows.push(`
      <tr>
        <td><b>${esc(d.source)}</b></td>
        <td><span class="tag blue">${esc(d.rate)}</span></td>
        <td>${esc(d.detail || '')}</td>
      </tr>`);
  }
  if (!rows.length) {
    return `<div class="notice-box">${esc(obtainFallback || '상세 획득 정보 없음')}</div>`;
  }
  return `
    ${obtainFallback ? `<div style="font-size:0.84rem;color:var(--muted);margin-bottom:8px">${esc(obtainFallback)}</div>` : ''}
    <div class="table-wrap">
      <table class="wiki-table">
        <thead><tr><th>획득처 / 거래 NPC</th><th>드롭 확률 / 필요 재화</th><th>세부 조건 · 비고</th></tr></thead>
        <tbody>${rows.join('')}</tbody>
      </table>
    </div>`;
}

/* ==================== Navigation & Routing ==================== */
function setActiveNav(route) {
  document.querySelectorAll('.side-link').forEach((el) => el.classList.toggle('active', el.dataset.route === route));
  const mobMap = { latecomer: 'more', spellbooks: 'more', bosses: 'more', builds: 'more', eyes: 'more', systems: 'more', bookmarks: 'more' };
  const mobRoute = mobMap[route] || route;
  document.querySelectorAll('.bnav-btn').forEach((el) => el.classList.toggle('active', el.dataset.route === mobRoute));
}

function navigate(route, pushHash = true) {
  closeMoreSheet();
  closeArticle(false);
  STATE.route = route;
  setActiveNav(route);
  if (pushHash) history.replaceState(null, '', `#${route}`);
  renderPage();
  window.scrollTo({ top: 0, behavior: 'instant' });
}

function handleHash() {
  const h = decodeURIComponent((location.hash || '#home').slice(1));
  if (!h || h === 'home') return navigate('home', false);
  const routes = ['home', 'latecomer', 'weapons', 'armors', 'trinkets', 'spellbooks', 'enchants', 'bosses', 'builds', 'eyes', 'systems', 'bookmarks'];
  if (routes.includes(h)) return navigate(h, false);
  const slash = h.indexOf('/');
  if (slash > 0) {
    const kind = h.slice(0, slash);
    const id = h.slice(slash + 1);
    const routeFor = { weapon: 'weapons', armor: 'armors', trinket: 'trinkets', spellbook: 'spellbooks', enchant: 'enchants', eye: 'eyes', boss: 'bosses' };
    if (routeFor[kind] && DB.byId[kind].has(id)) {
      STATE.route = routeFor[kind];
      setActiveNav(STATE.route);
      renderPage();
      openArticle(kind, id, false);
      return;
    }
  }
  navigate('home', false);
}

/* ==================== Page Renderers ==================== */
function renderPage() {
  const el = $('content');
  switch (STATE.route) {
    case 'home': return renderHome(el);
    case 'latecomer': return renderLatecomer(el);
    case 'weapons': return renderWeapons(el);
    case 'armors': return renderArmors(el);
    case 'trinkets': return renderTrinkets(el);
    case 'spellbooks': return renderSpellbooks(el);
    case 'enchants': return renderEnchants(el);
    case 'bosses': return renderBosses(el);
    case 'builds': return renderBuilds(el);
    case 'eyes': return renderEyes(el);
    case 'systems': return renderSystems(el);
    case 'bookmarks': return renderBookmarks(el);
    default: return renderHome(el);
  }
}

function renderHome(el) {
  const activeEnch = DB.enchants.filter((e) => !e.disabled).length;
  const offEnch = DB.enchants.filter((e) => e.disabled).length;
  const wRec = DB.weapons.filter((w) => w.recipes.length > 0).length;
  const aRec = DB.armors.filter((a) => a.piece_recipes.length > 0).length;

  el.innerHTML = `
    <div class="wiki-header">
      <h1 class="wiki-h1">진지팟 프로미넌스 II 위키</h1>
      <p class="wiki-lead">Prominence II: Hasturian Era v4.2.0 (MC 1.20.1 Fabric) 서버의 실제 모드·데이터팩·설정 파일에서 추출한 정식 데이터 백과사전입니다.</p>
    </div>

    <div class="home-grid">
      <button class="portal-card featured" data-go="latecomer">
        <div class="portal-top"><span class="portal-title">🚀 후발대 가이드라인</span><span class="portal-cnt">${STATE.checkedLc.size}/16 완료</span></div>
        <div class="portal-desc">뒤늦게 합류한 파티원 전용! 바즈 NPC 직구·드래곤 동행·네더라이트 4배 증식·Lv.1→60 초고속 체크리스트</div>
      </button>
      <button class="portal-card" data-go="weapons">
        <div class="portal-top"><span class="portal-title">⚔ 무기 도감</span><span class="portal-cnt">${DB.weapons.length}종</span></div>
        <div class="portal-desc">S+~C 정량 티어 분석, Better Combat 콤보 실효 DPS, 3×3 조합법(${wRec}종) 및 보스 드롭 확률</div>
      </button>
      <button class="portal-card" data-go="armors">
        <div class="portal-top"><span class="portal-title">🛡 방어구 도감</span><span class="portal-cnt">${DB.armors.length}세트</span></div>
        <div class="portal-desc">태초 17세트 · MCDA 24세트 · 신화 7세트 · 직업 방어구 전체 S+~C 티어, 부위별 조합법(${aRec}세트)</div>
      </button>
      <button class="portal-card" data-go="trinkets">
        <div class="portal-top"><span class="portal-title">💍 장신구 도감</span><span class="portal-cnt">${DB.trinkets.length}종</span></div>
        <div class="portal-desc">반지 · 목걸이 · 장갑 · 벨트 · 배낭 · 날개 · 부적 전체 실측 수치, S+~C 티어 및 서버 금지 안내</div>
      </button>
      <button class="portal-card" data-go="spellbooks">
        <div class="portal-top"><span class="portal-title">📖 주문서 · 스킬</span><span class="portal-cnt">${DB.spellbooks.length}권 · 104스킬</span></div>
        <div class="portal-desc">1~3등급 직업별 주문서 제작법 및 모든 스킬의 시전 시간·쿨타임·피해 계수</div>
      </button>
      <button class="portal-card" data-go="enchants">
        <div class="portal-top"><span class="portal-title">✦ 인챈트 도감</span><span class="portal-cnt">${DB.enchants.length}종</span></div>
        <div class="portal-desc">활성 ${activeEnch}종 + 서버 비활성화 ${offEnch}종 전수조사. 바이트코드 실측 충돌·호환 규칙 완전 수록</div>
      </button>
      <button class="portal-card" data-go="bosses">
        <div class="portal-top"><span class="portal-title">☠ 보스 도감</span><span class="portal-cnt">${DB.bosses.length}종</span></div>
        <div class="portal-desc">1~4막 진행 순서별 실측 HP·방어력·공격력(CEA 반영), 필수 요구 레벨, 소환 아이템 조합법 및 드롭 확률표</div>
      </button>
      <button class="portal-card" data-go="builds">
        <div class="portal-top"><span class="portal-title">◈ 직업별 빌드</span><span class="portal-cnt">${DB.builds.length}직업</span></div>
        <div class="portal-desc">도적 · 서리 죽기 · 주문검사 · 전사 · 성기사 · 궁수 · 마법사 · 무투가 성장 루트</div>
      </button>
      <button class="portal-card" data-go="eyes">
        <div class="portal-top"><span class="portal-title">◉ 엔드의 눈 (End Remastered)</span><span class="portal-cnt">${STATE.checkedEyes.size}/12 수집</span></div>
        <div class="portal-desc">16종 전체 상자·보스 드롭 확률표, 나침반 구조물 ID, 제작법 및 개인 수집 체크리스트</div>
      </button>
      <button class="portal-card" data-go="systems">
        <div class="portal-top"><span class="portal-title">⚙ 강화 · 확률 · 시스템</span><span class="portal-cnt">실측 표</span></div>
        <div class="portal-desc">장비 인챈트 상한(6/8/10), Zenith 책장·추출 고서, 모루 재련 등급 확률표, 재흡수 계산기</div>
      </button>
      <button class="portal-card" data-go="bookmarks">
        <div class="portal-top"><span class="portal-title">★ 내 북마크</span><span class="portal-cnt">${STATE.bookmarks.size}개</span></div>
        <div class="portal-desc">자주 참조하는 무기·방어구·인챈트·주문서 문서 저장 목록</div>
      </button>
    </div>

    <h2 class="wiki-h2">우리 서버 핵심 규칙 요약 (실제 설정 기준)</h2>
    <div class="spec-summary-grid">
      <div class="spec-panel">
        <h3>인챈트 슬롯 상한 및 호환 규칙</h3>
        <ul>
          <li><b>슬롯 상한 (Sortilege)</b>: 일반 장비 <b>6개</b> · 고유/전설 장비 <b>8개</b> · 종결 유물/태초 세트 <b>10개</b> (저주 포함)</li>
          <li><b>방어 인챈트 중복 허용</b>: <code>보호</code> + 화염/폭발/발사체/마법 보호 + Extra RPG 6대 방어 인챈트 전부 동시 장착 가능</li>
          <li><b>주요 최대 레벨 (Zenith)</b>: 보호 Lv.5 · 날카로움/강타 Lv.6(+48%/+72%) · 힘 Lv.7 · 수호 Lv.10 · 곡예사 Lv.9 · 연속 구르기 Lv.6</li>
        </ul>
      </div>
      <div class="spec-panel">
        <h3>전투 · 주문 엔진 설정</h3>
        <ul>
          <li><b>주문 룬 소모 없음</b> (<code>spell_cost_item_allowed: false</code>)</li>
          <li><b>주문 가속 → 쿨타임 감소</b> (<code>haste_affects_cooldown: true</code>)</li>
          <li><b>무기 스킬 시전 시 내구도 소모</b> (<code>spell_cost_durability_allowed: true</code>) — 수선 권장</li>
          <li><b>검류 무기 주문 시전 허용</b> (<code>add_spell_casting_to_swords: true</code>)</li>
        </ul>
      </div>
      <div class="spec-panel">
        <h3>드롭 · 진화 · 엔드 차원 규칙</h3>
        <ul>
          <li><b>Simply Swords 고유 무기</b>: 하스투르 마구스 70% · 아라크네 50% · 옵시딜리스 40% · 엔더 드래곤 35% · 일반 상자 0.5% (90상자 천장)</li>
          <li><b>잠든 유물 진화</b>: 보스 소환 대신 제작대 조합(<code>SimplySwords-Awakening_fix</code> 적용)</li>
          <li><b>엔더 드래곤 재소환</b>: 중앙 종탑 4방향 기반암 받침대(거리 7칸)에 엔드 수정 4개 설치 (드래곤 알은 최초 1회만 드롭)</li>
        </ul>
      </div>
    </div>
  `;
  el.querySelectorAll('[data-go]').forEach((b) => (b.onclick = () => navigate(b.dataset.go)));
}

/* ---------- WEAPONS ---------- */
const W_CATS = [
  { id: 'all', label: '전체' },
  { id: 'prominent', label: '종결 유물 (Prominent)' },
  { id: 'simplyswords', label: '고유 · 룬 (Simply Swords)' },
  { id: 'soulsweapons', label: '영혼 전설 (Soulslike)' },
  { id: 'class', label: '직업 무기 (RPG Series)' },
  { id: 'mcdw', label: '던전 무기 (MCDW)' },
  { id: 'special', label: '보스 · 특수 · 신화' },
];
const W_BUILDS = ['all', '물리/근접', '도적/쌍수', '서리/냉기', '화염/태양', '영혼/어둠', '번개/비전', '신성/탱커', '원거리'];

function renderWeapons(el) {
  el.innerHTML = `
    <div class="wiki-header">
      <h1 class="wiki-h1">무기 도감</h1>
      <p class="wiki-lead">서버 활성 무기 전체 ${DB.weapons.length}종의 실측 공격력·공속·Better Combat 콤보 배율(실효 DPS), 인챈트 상한, S+~C 정량 티어 분석 및 조합법·드롭 확률표입니다. (서버 금지 품목 제외)</p>
    </div>
    <details class="tier-legend">
      <summary>📊 무기 티어 평가 기준표 보기 (S+ ~ C 정량 분석 기준)</summary>
      <div class="tier-legend-body">
        <div class="tier-legend-item">${tierPill('S+', 'S+ 종결')}<span>스켈락 종결 유물(인챈트 10칸) 및 속삭이는 바람·태양불꽃·별빛대장간 등 최상위 보스/고유 종결 무기</span></div>
        <div class="tier-legend-item">${tierPill('S', 'S 최상위')}<span>인챈트 8칸 고유·전설 무기, RPG Series 최상위(에테르니움·루비·수정·빙하), 테라 블레이드·불타는 루비</span></div>
        <div class="tier-legend-item">${tierPill('A', 'A 상위 실전')}<span>네더라이트/다이아 직업 무기, 룬(Runic) 무기, 마인셀즈·신화·고급 네더라이트 등 중후반 실전 주력</span></div>
        <div class="tier-legend-item">${tierPill('B', 'B 중반 주력')}<span>제작 접근성이 높은 초반~중반 전환 무기 (Simply Swords 다이아/네더라이트 일반, 바닐라, MCDW 철 등)</span></div>
        <div class="tier-legend-item">${tierPill('C', 'C 초반/입문')}<span>극초반 입문·채집(식칼)·유틸 전용 무기 또는 서버 설정 사용 비활성화(disable_use) 품목</span></div>
      </div>
    </details>
    <div class="toolbar">
      <div class="tool-row">
        <input id="wQ" class="local-search" type="search" value="${esc(STATE.w.q)}" placeholder="무기 이름, 모드, 스킬, 재료 검색 (예: 속삭이는 바람, 가즈, 원숭이, 테라, 핫토리, 룬...)" />
        <select id="wSort" class="select-sm">
          <option value="tier" ${STATE.w.sort === 'tier' ? 'selected' : ''}>정렬: 티어 · 종합점수순</option>
          <option value="eff_dps" ${STATE.w.sort === 'eff_dps' ? 'selected' : ''}>정렬: 실효 DPS 높은 순</option>
          <option value="dmg" ${STATE.w.sort === 'dmg' ? 'selected' : ''}>정렬: 단발 공격력순</option>
          <option value="name" ${STATE.w.sort === 'name' ? 'selected' : ''}>정렬: 가나다순</option>
        </select>
      </div>
      <div id="wCats" class="tab-strip"></div>
      <div id="wTiers" class="tier-strip"></div>
      <div id="wBuilds" class="chip-strip"></div>
    </div>
    <div class="result-meta"><span id="wCnt"></span><span>카드를 선택하면 티어 분석, 콤보 배율, 3×3 조합법 및 드롭 확률표가 열립니다.</span></div>
    <div id="wGrid" class="item-grid"></div>
    <div id="wMore"></div>
  `;
  $('wQ').oninput = (e) => { STATE.w.q = e.target.value; STATE.w.limit = 60; updateWeaponsList(); };
  $('wSort').onchange = (e) => { STATE.w.sort = e.target.value; STATE.w.limit = 60; updateWeaponsList(); };
  updateWeaponsList();
}

function updateWeaponsList() {
  $('wCats').innerHTML = W_CATS.map((c) => {
    const cnt = c.id === 'all' ? DB.weapons.length : DB.weapons.filter((w) => w.category === c.id).length;
    return `<button class="f-tab ${STATE.w.cat === c.id ? 'active' : ''}" data-c="${c.id}">${c.label} <span class="cnt">${cnt}</span></button>`;
  }).join('');
  $('wCats').querySelectorAll('.f-tab').forEach((b) => (b.onclick = () => { STATE.w.cat = b.dataset.c; STATE.w.limit = 60; updateWeaponsList(); }));

  const catPool = STATE.w.cat === 'all' ? DB.weapons : DB.weapons.filter((w) => w.category === STATE.w.cat);
  renderTierStrip('wTiers', catPool, STATE.w.tier, (tg) => { STATE.w.tier = tg; STATE.w.limit = 60; updateWeaponsList(); });

  $('wBuilds').innerHTML = W_BUILDS.map((b) => {
    const lbl = b === 'all' ? '전체 빌드' : b;
    return `<button class="f-chip ${STATE.w.build === b ? 'active' : ''}" data-b="${b}">${lbl}</button>`;
  }).join('');
  $('wBuilds').querySelectorAll('.f-chip').forEach((b) => (b.onclick = () => { STATE.w.build = b.dataset.b; STATE.w.limit = 60; updateWeaponsList(); }));

  const kw = STATE.w.q.trim().toLowerCase();
  const list = catPool
    .filter((w) => {
      if (STATE.w.tier !== 'all' && w.tier_grade !== STATE.w.tier) return false;
      if (STATE.w.build !== 'all' && !w.builds.includes(STATE.w.build)) return false;
      if (kw) {
        const hay = [w.ko, w.en, w.id, w.category_label, w.wtype, w.school, w.summary, w.tier_analysis || '', w.obtain, ...w.abilities, ...w.builds].join(' ').toLowerCase();
        return kw.split(/\s+/).every((t) => hay.includes(t));
      }
      return true;
    })
    .sort((a, b) => {
      if (STATE.w.sort === 'eff_dps') return (b.eff_dps || b.dps) - (a.eff_dps || a.dps) || a.tier_rank - b.tier_rank;
      if (STATE.w.sort === 'dmg') return b.dmg_num - a.dmg_num || a.tier_rank - b.tier_rank;
      if (STATE.w.sort === 'name') return a.ko.localeCompare(b.ko, 'ko');
      return a.tier_rank - b.tier_rank || (b.tier_score || 0) - (a.tier_score || 0) || (b.eff_dps || b.dps) - (a.eff_dps || a.dps);
    });

  $('wCnt').innerHTML = `검색 결과: <b>${list.length}</b> / 전체 ${DB.weapons.length}종`;
  if (!list.length) {
    $('wGrid').innerHTML = `<div class="notice-box">조건에 일치하는 무기가 없습니다.</div>`;
    $('wMore').innerHTML = '';
    return;
  }
  const visible = list.slice(0, STATE.w.limit);
  $('wGrid').innerHTML = visible
    .map((w) => {
      const hasRec = w.recipes.length > 0;
      const hasDrop = w.drops.length > 0 || w.trades.length > 0;
      const cmTag = w.combo_mult && w.combo_mult !== 1 ? ` (×${w.combo_mult})` : '';
      const dpsVal = w.eff_dps || w.dps || 0;
      return `
        <article class="item-card ${w.disabled_use ? 'off' : ''}" data-wid="${esc(w.id)}">
          <div class="ic-head">
            ${iconHtml(w.id, '⚔')}
            <div class="ic-titles">
              <div class="tag-row">
                ${tierPill(w.tier_grade, w.tier)}
                <span class="tag">${esc(w.handed)} · ${esc(w.wtype)}</span>
                <span class="tag teal">인챈트 ${w.enchant_limit}칸</span>
              </div>
              <div class="ic-name">${esc(w.ko)}</div>
              <div class="ic-en">${esc(w.en)}${w.stage ? ` · ${esc(w.stage)}` : ''}</div>
            </div>
          </div>
          <div class="ic-stats">
            <span class="st-chip">공격력 <b>${esc(w.dmg)}</b></span>
            <span class="st-chip">공속 <b>${esc(w.spd)}</b></span>
            ${dpsVal > 0 ? `<span class="st-chip">실효 DPS <b>${dpsVal}</b>${cmTag}</span>` : ''}
            ${w.school ? `<span class="st-chip">${esc(w.school)}</span>` : ''}
          </div>
          <div class="ic-desc">${esc(w.tier_analysis || w.summary)}</div>
          <div class="ic-foot">
            <span>${hasRec ? '조합법 있음' : '드롭/특수 획득'}${hasDrop ? ' · 확률표' : ''}</span>
            <span style="color:var(--accent);font-weight:700">문서 보기 →</span>
          </div>
        </article>`;
    })
    .join('');
  $('wGrid').querySelectorAll('.item-card').forEach((el) => (el.onclick = () => openArticle('weapon', el.dataset.wid)));
  renderLoadMore(
    'wMore',
    visible.length,
    list.length,
    60,
    () => { STATE.w.limit += 60; updateWeaponsList(); },
    () => { STATE.w.limit = list.length; updateWeaponsList(); }
  );
}

/* ---------- ARMORS ---------- */
const A_CATS = [
  { id: 'all', label: '전체' },
  { id: 'prominent', label: '태초 종결 (17종)' },
  { id: 'rpg_class', label: '직업 방어구 (RPG)' },
  { id: 'mcda', label: '던전 방어구 (MCDA 24종)' },
  { id: 'special', label: '특수 · 신화 · 보스' },
];

function matchArmorCat(a, cat) {
  if (cat === 'all') return true;
  if (cat === 'rpg_class') return a.category === 'rpg_class' || a.category === 'class';
  return a.category === cat;
}

function renderArmors(el) {
  el.innerHTML = `
    <div class="wiki-header">
      <h1 class="wiki-h1">방어구 도감</h1>
      <p class="wiki-lead">서버 활성 방어구 전체 ${DB.armors.length}세트의 방어력·강도, S+~C 티어 분석, 인챈트 상한(6/8/10칸), 부위별 조합법 및 바즈 NPC 거래표입니다.</p>
    </div>
    <details class="tier-legend">
      <summary>📊 방어구 티어 평가 기준표 보기 (S+ ~ C)</summary>
      <div class="tier-legend-body">
        <div class="tier-legend-item">${tierPill('S+', 'S+ 종결')}<span>태초의 직업 방어구 17세트 (인챈트 10칸 + 2/4세트 종결 효과)</span></div>
        <div class="tier-legend-item">${tierPill('S', 'S 최상위')}<span>영혼무희·타이탄의 수의·마도학자(재흡수+40)·얼음결속·사파이어/토파즈·테라강철·네더라이트 직업 상위</span></div>
        <div class="tier-legend-item">${tierPill('A', 'A 상위 실전')}<span>RPG 2티어 직업 방어구(암살자/광전사/성전사 등), MCDA 영웅/다크, 신화/고급 네더라이트, 바닐라 네더라이트</span></div>
        <div class="tier-legend-item">${tierPill('B', 'B 중반 주력')}<span>RPG 1티어 입문, MCDA 중반 세트(늑대/여우/거미 등), 마나합금·다이아몬드</span></div>
        <div class="tier-legend-item">${tierPill('C', 'C 초반/입문')}<span>극초반 방어구 및 진화 재료·유틸 전용 경갑</span></div>
      </div>
    </details>
    <div class="toolbar">
      <div class="tool-row">
        <input id="aQ" class="local-search" type="search" value="${esc(STATE.a.q)}" placeholder="방어구 이름, 세트 효과, 스탯 검색 (예: 암살자, 영혼무희, 타이탄, 재흡수, 사파이어, 테라강철...)" />
        <select id="aSort" class="select-sm">
          <option value="tier" ${STATE.a.sort === 'tier' ? 'selected' : ''}>정렬: 티어 · 종합점수순</option>
          <option value="armor" ${STATE.a.sort === 'armor' ? 'selected' : ''}>정렬: 방어력 높은 순</option>
          <option value="name" ${STATE.a.sort === 'name' ? 'selected' : ''}>정렬: 가나다순</option>
        </select>
      </div>
      <div id="aCats" class="tab-strip"></div>
      <div id="aTiers" class="tier-strip"></div>
      <div id="aBuilds" class="chip-strip"></div>
    </div>
    <div class="result-meta"><span id="aCnt"></span><span>카드를 선택하면 티어 평가, 부위별 조합법 및 총 재료 합계가 열립니다.</span></div>
    <div id="aGrid" class="item-grid"></div>
    <div id="aMore"></div>
  `;
  $('aQ').oninput = (e) => { STATE.a.q = e.target.value; STATE.a.limit = 60; updateArmorsList(); };
  $('aSort').onchange = (e) => { STATE.a.sort = e.target.value; STATE.a.limit = 60; updateArmorsList(); };
  updateArmorsList();
}

function updateArmorsList() {
  $('aCats').innerHTML = A_CATS.map((c) => {
    const cnt = DB.armors.filter((a) => matchArmorCat(a, c.id)).length;
    return `<button class="f-tab ${STATE.a.cat === c.id ? 'active' : ''}" data-c="${c.id}">${c.label} <span class="cnt">${cnt}</span></button>`;
  }).join('');
  $('aCats').querySelectorAll('.f-tab').forEach((b) => (b.onclick = () => { STATE.a.cat = b.dataset.c; STATE.a.limit = 60; updateArmorsList(); }));

  const catPool = DB.armors.filter((a) => matchArmorCat(a, STATE.a.cat));
  renderTierStrip('aTiers', catPool, STATE.a.tier, (tg) => { STATE.a.tier = tg; STATE.a.limit = 60; updateArmorsList(); });

  $('aBuilds').innerHTML = W_BUILDS.map((b) => {
    const lbl = b === 'all' ? '전체 빌드' : b;
    return `<button class="f-chip ${STATE.a.build === b ? 'active' : ''}" data-b="${b}">${lbl}</button>`;
  }).join('');
  $('aBuilds').querySelectorAll('.f-chip').forEach((b) => (b.onclick = () => { STATE.a.build = b.dataset.b; STATE.a.limit = 60; updateArmorsList(); }));

  const kw = STATE.a.q.trim().toLowerCase();
  const list = catPool
    .filter((a) => {
      if (STATE.a.tier !== 'all' && a.tier_grade !== STATE.a.tier) return false;
      if (STATE.a.build !== 'all' && !a.builds.includes(STATE.a.build)) return false;
      if (kw) {
        const hay = [a.ko, a.en, a.id, a.stat_summary, a.summary, a.tier_analysis || '', a.obtain, ...a.details, ...a.builds].join(' ').toLowerCase();
        return kw.split(/\s+/).every((t) => hay.includes(t));
      }
      return true;
    })
    .sort((a, b) => {
      if (STATE.a.sort === 'armor') return b.armor_val - a.armor_val || a.tier_rank - b.tier_rank;
      if (STATE.a.sort === 'name') return a.ko.localeCompare(b.ko, 'ko');
      return a.tier_rank - b.tier_rank || (b.tier_score || 0) - (a.tier_score || 0) || b.armor_val - a.armor_val;
    });

  $('aCnt').innerHTML = `검색 결과: <b>${list.length}</b> / 전체 ${DB.armors.length}세트`;
  if (!list.length) {
    $('aGrid').innerHTML = `<div class="notice-box">조건에 일치하는 방어구가 없습니다.</div>`;
    $('aMore').innerHTML = '';
    return;
  }
  const visible = list.slice(0, STATE.a.limit);
  $('aGrid').innerHTML = visible
    .map((a) => {
      const hasRec = a.piece_recipes.length > 0;
      const hasNpc = a.trades.length > 0;
      return `
        <article class="item-card" data-aid="${esc(a.id)}">
          <div class="ic-head">
            ${iconHtml(a.id, '🛡')}
            <div class="ic-titles">
              <div class="tag-row">
                ${tierPill(a.tier_grade, a.tier)}
                <span class="tag">방어 ${esc(a.armor_str)} · 강도 ${esc(a.toughness)}</span>
                <span class="tag teal">인챈트 ${a.enchant_limit}칸</span>
              </div>
              <div class="ic-name">${esc(a.ko)}</div>
              <div class="ic-en">${esc(a.en)}${a.stage ? ` · ${esc(a.stage)}` : ''}</div>
            </div>
          </div>
          <div class="ic-stats"><span class="st-chip">${esc(a.stat_summary)}</span></div>
          <div class="ic-desc">${esc(a.tier_analysis || a.summary)}</div>
          <div class="ic-foot">
            <span>${hasRec ? '부위별 조합법' : '대장간/진행 획득'}${hasNpc ? ' · 바즈 NPC 직구' : ''}</span>
            <span style="color:var(--accent);font-weight:700">문서 보기 →</span>
          </div>
        </article>`;
    })
    .join('');
  $('aGrid').querySelectorAll('.item-card').forEach((el) => (el.onclick = () => openArticle('armor', el.dataset.aid)));
  renderLoadMore(
    'aMore',
    visible.length,
    list.length,
    60,
    () => { STATE.a.limit += 60; updateArmorsList(); },
    () => { STATE.a.limit = list.length; updateArmorsList(); }
  );
}

/* ---------- TRINKETS (BRAND NEW!) ---------- */
const T_SLOTS = [
  { id: 'all', label: '전체 슬롯' },
  { id: 'ring', label: '반지' },
  { id: 'necklace', label: '목걸이' },
  { id: 'glove', label: '장갑 · 완갑' },
  { id: 'belt', label: '벨트 · 허리띠' },
  { id: 'back', label: '등 · 배낭 · 날개' },
  { id: 'misc', label: '모자 · 신발 · 부적' },
];

function renderTrinkets(el) {
  el.innerHTML = `
    <div class="wiki-header">
      <h1 class="wiki-h1">장신구 도감 (Trinkets)</h1>
      <p class="wiki-lead">서버 활성 전투·유틸 장신구 ${DB.trinkets.length}종의 슬롯별 실측 수치, S+~C 티어 평가 및 조합·드롭 정보입니다. (Jewelry · Death Knights · Extra RPG · Artifacts · Things · Botania · 배낭 · 날개 · 부적)</p>
    </div>
    <div class="notice-box warn">
      <b>서버 금지 장신구 주의 (<code>item_obliterator.json5</code>)</b> — <b>야생의 발톱(Feral Claws)</b>, <b>부서진 시계(Broken Watch)</b>, <b>빈 융합체(Empty Agglomeration)</b>, <b>보타니아 망토류(*_cloak)</b>는 서버에서 금지되어 본 도감에서 제외되었습니다. (근접 장갑은 <b>뱀파이어 장갑 / 힘의 장갑 / 거북 완갑</b>을 추천합니다.)
    </div>
    <div class="toolbar">
      <div class="tool-row">
        <input id="tQ" class="local-search" type="search" value="${esc(STATE.t.q)}" placeholder="장신구 이름, 효과, 모드 검색 (예: 엔젤리스타, 뱀파이어, 거북 완갑, 재흡수, 드래곤, 오딘, 물약 부적...)" />
        <select id="tSort" class="select-sm">
          <option value="tier" ${STATE.t.sort === 'tier' ? 'selected' : ''}>정렬: 티어순 (S+→C)</option>
          <option value="slot" ${STATE.t.sort === 'slot' ? 'selected' : ''}>정렬: 슬롯별</option>
          <option value="name" ${STATE.t.sort === 'name' ? 'selected' : ''}>정렬: 가나다순</option>
        </select>
      </div>
      <div id="tSlots" class="tab-strip"></div>
      <div id="tTiers" class="tier-strip"></div>
      <div id="tBuilds" class="chip-strip"></div>
    </div>
    <div class="result-meta"><span id="tCnt"></span><span>카드를 선택하면 정확한 서버 실측 수치, 티어 분석 및 조합/드롭처가 열립니다.</span></div>
    <div id="tGrid" class="item-grid"></div>
    <div id="tMore"></div>
  `;
  $('tQ').oninput = (e) => { STATE.t.q = e.target.value; STATE.t.limit = 60; updateTrinketsList(); };
  $('tSort').onchange = (e) => { STATE.t.sort = e.target.value; STATE.t.limit = 60; updateTrinketsList(); };
  updateTrinketsList();
}

function updateTrinketsList() {
  $('tSlots').innerHTML = T_SLOTS.map((s) => {
    const cnt = s.id === 'all' ? DB.trinkets.length : DB.trinkets.filter((t) => t.slot === s.id).length;
    return `<button class="f-tab ${STATE.t.slot === s.id ? 'active' : ''}" data-s="${s.id}">${s.label} <span class="cnt">${cnt}</span></button>`;
  }).join('');
  $('tSlots').querySelectorAll('.f-tab').forEach((b) => (b.onclick = () => { STATE.t.slot = b.dataset.s; STATE.t.limit = 60; updateTrinketsList(); }));

  const slotPool = STATE.t.slot === 'all' ? DB.trinkets : DB.trinkets.filter((t) => t.slot === STATE.t.slot);
  renderTierStrip('tTiers', slotPool, STATE.t.tier, (tg) => { STATE.t.tier = tg; STATE.t.limit = 60; updateTrinketsList(); });

  $('tBuilds').innerHTML = W_BUILDS.map((b) => {
    const lbl = b === 'all' ? '전체 빌드' : b;
    return `<button class="f-chip ${STATE.t.build === b ? 'active' : ''}" data-b="${b}">${lbl}</button>`;
  }).join('');
  $('tBuilds').querySelectorAll('.f-chip').forEach((b) => (b.onclick = () => { STATE.t.build = b.dataset.b; STATE.t.limit = 60; updateTrinketsList(); }));

  const kw = STATE.t.q.trim().toLowerCase();
  const list = slotPool
    .filter((t) => {
      if (STATE.t.tier !== 'all' && t.tier_grade !== STATE.t.tier) return false;
      if (STATE.t.build !== 'all' && !t.builds.includes(STATE.t.build)) return false;
      if (kw) {
        const hay = [t.ko, t.en, t.id, t.mod, t.slot_label, t.stats, t.summary, t.tier_analysis, t.obtain, ...t.abilities, ...t.builds].join(' ').toLowerCase();
        return kw.split(/\s+/).every((tk) => hay.includes(tk));
      }
      return true;
    })
    .sort((a, b) => {
      if (STATE.t.sort === 'slot') return a.slot.localeCompare(b.slot) || a.tier_rank - b.tier_rank || a.ko.localeCompare(b.ko, 'ko');
      if (STATE.t.sort === 'name') return a.ko.localeCompare(b.ko, 'ko');
      return a.tier_rank - b.tier_rank || a.slot.localeCompare(b.slot) || a.ko.localeCompare(b.ko, 'ko');
    });

  $('tCnt').innerHTML = `검색 결과: <b>${list.length}</b> / 전체 ${DB.trinkets.length}종`;
  if (!list.length) {
    $('tGrid').innerHTML = `<div class="notice-box">조건에 일치하는 장신구가 없습니다.</div>`;
    $('tMore').innerHTML = '';
    return;
  }
  const visible = list.slice(0, STATE.t.limit);
  $('tGrid').innerHTML = visible
    .map((t) => {
      const hasRec = t.recipes.length > 0;
      const hasDrop = t.drops.length > 0 || t.trades.length > 0;
      return `
        <article class="item-card" data-tid="${esc(t.id)}">
          <div class="ic-head">
            ${iconHtml(t.id, '💍')}
            <div class="ic-titles">
              <div class="tag-row">
                ${tierPill(t.tier_grade, t.tier)}
                <span class="tag blue">${esc(t.slot_label)}</span>
                <span class="tag">${esc(t.mod)}</span>
              </div>
              <div class="ic-name">${esc(t.ko)}</div>
              <div class="ic-en">${esc(t.en)} · ${esc(t.stage)}</div>
            </div>
          </div>
          <div class="ic-stats"><span class="st-chip"><b>${esc(t.stats)}</b></span></div>
          <div class="ic-desc">${esc(t.tier_analysis)}</div>
          <div class="ic-foot">
            <span>${hasRec ? '조합법 있음' : '탐험/드롭/보상'}${hasDrop ? ' · 확률표' : ''}</span>
            <span style="color:var(--accent);font-weight:700">문서 보기 →</span>
          </div>
        </article>`;
    })
    .join('');
  $('tGrid').querySelectorAll('.item-card').forEach((el) => (el.onclick = () => openArticle('trinket', el.dataset.tid)));
  renderLoadMore(
    'tMore',
    visible.length,
    list.length,
    60,
    () => { STATE.t.limit += 60; updateTrinketsList(); },
    () => { STATE.t.limit = list.length; updateTrinketsList(); }
  );
}

/* ---------- SPELLBOOKS ---------- */
function renderSpellbooks(el) {
  el.innerHTML = `
    <div class="wiki-header">
      <h1 class="wiki-h1">주문서 · 스킬 도감</h1>
      <p class="wiki-lead">서버 내 전체 ${DB.spellbooks.length}종의 주문서와 104개 스킬의 시전 시간, 쿨타임, 사거리 및 피해 계수 실측 데이터입니다. (룬 소모 없음 · 주문 가속 시 쿨타임 비례 감소)</p>
    </div>
    <div class="toolbar">
      <div class="tool-row">
        <input id="sbQ" class="local-search" type="search" value="${esc(STATE.sb.q)}" placeholder="주문서 이름, 직업, 스킬명 검색 (예: 도적, 냉기, 난도질, 그림자, 절멸, 화염구...)" />
      </div>
      <div id="sbTiers" class="tab-strip"></div>
    </div>
    <div class="result-meta"><span id="sbCnt"></span><span>카드를 선택하면 주문서 조합법과 수록 스킬 4종의 전체 수치를 확인할 수 있습니다.</span></div>
    <div id="sbGrid" class="item-grid"></div>
  `;
  $('sbQ').oninput = (e) => { STATE.sb.q = e.target.value; updateSpellbooksList(); };
  updateSpellbooksList();
}

function updateSpellbooksList() {
  const tiers = [
    { id: 0, label: '전체 등급' },
    { id: 1, label: '1등급 (기본)' },
    { id: 2, label: '2등급 (전직)' },
    { id: 3, label: '3등급 (상위)' },
  ];
  $('sbTiers').innerHTML = tiers
    .map((t) => {
      const cnt = t.id === 0 ? DB.spellbooks.length : DB.spellbooks.filter((b) => b.tier === t.id).length;
      return `<button class="f-tab ${STATE.sb.tier === t.id ? 'active' : ''}" data-t="${t.id}">${t.label} <span class="cnt">${cnt}</span></button>`;
    })
    .join('');
  $('sbTiers').querySelectorAll('.f-tab').forEach((b) => (b.onclick = () => { STATE.sb.tier = Number(b.dataset.t); updateSpellbooksList(); }));

  const kw = STATE.sb.q.trim().toLowerCase();
  const list = DB.spellbooks.filter((b) => {
    if (STATE.sb.tier && b.tier !== STATE.sb.tier) return false;
    if (kw) {
      const spTxt = b.spells.map((s) => `${s.name} ${s.desc} ${s.school}`).join(' ');
      const hay = `${b.ko} ${b.en} ${b.id} ${b.role} ${b.btag} ${b.summary} ${b.obtain} ${spTxt}`.toLowerCase();
      return kw.split(/\s+/).every((t) => hay.includes(t));
    }
    return true;
  });

  $('sbCnt').innerHTML = `검색 결과: <b>${list.length}</b> / 전체 ${DB.spellbooks.length}권`;
  $('sbGrid').innerHTML = list
    .map((b) => {
      const tCls = b.tier === 3 ? 'gold' : b.tier === 2 ? 'purple' : 'blue';
      const spNames = b.spells.map((s) => `<span class="st-chip">${esc(s.name)}</span>`).join('');
      return `
        <article class="item-card" data-sbid="${esc(b.id)}">
          <div class="ic-head">
            ${iconHtml(b.id, '📖')}
            <div class="ic-titles">
              <div class="tag-row">
                <span class="tag ${tCls}">${esc(b.tier_label)}</span>
                <span class="tag">${esc(b.role)}</span>
                ${b.diff ? `<span class="tag">난이도: ${esc(b.diff)}</span>` : ''}
              </div>
              <div class="ic-name">${esc(b.ko)}</div>
              <div class="ic-en">${esc(b.en)}</div>
            </div>
          </div>
          <div class="ic-stats">${spNames}</div>
          <div class="ic-desc">${esc(b.summary)}</div>
          <div class="ic-foot">
            <span>스킬 ${b.spells.length}종 수록</span>
            <span style="color:var(--accent);font-weight:700">상세 수치 보기 →</span>
          </div>
        </article>`;
    })
    .join('');
  $('sbGrid').querySelectorAll('.item-card').forEach((el) => (el.onclick = () => openArticle('spellbook', el.dataset.sbid)));
}

/* ---------- ENCHANTS ---------- */
const E_CATS = [
  { id: 'all', label: '전체' },
  { id: 'melee', label: '근접 무기' },
  { id: 'ranged', label: '활 · 석궁 · 원거리' },
  { id: 'magic', label: '주문 · 마법' },
  { id: 'armor', label: '방어구' },
  { id: 'shield', label: '방패' },
  { id: 'tool', label: '도구 · 채굴' },
  { id: 'util', label: '유틸 · 특수' },
  { id: 'curse', label: '저주 · 주의' },
  { id: 'disabled', label: '서버 비활성화' },
];
const E_CHIPS = [
  { id: 'all', label: '전체 필터' },
  { id: 'top', label: '필수 · 1티어' },
  { id: 'trade', label: '사서 주민 거래 가능' },
  { id: 'treasure', label: '보물 · 특수 획득' },
  { id: 'changed', label: '서버 수치/규칙 변경됨' },
  { id: 'mod:바닐라', label: '바닐라' },
  { id: 'mod:MCDW', label: 'MCDW' },
  { id: 'mod:MCDA', label: 'MCDA' },
  { id: 'mod:Zenith', label: 'Zenith' },
  { id: 'mod:Spell Power', label: 'Spell Power' },
  { id: 'mod:Extra RPG', label: 'Extra RPG' },
  { id: 'mod:Combat Roll', label: 'Combat Roll' },
];

function renderEnchants(el) {
  const actCnt = DB.enchants.filter((e) => !e.disabled).length;
  const offCnt = DB.enchants.filter((e) => e.disabled).length;
  el.innerHTML = `
    <div class="wiki-header">
      <h1 class="wiki-h1">인챈트 도감 (전수조사)</h1>
      <p class="wiki-lead">서버 <code>zenith/enchantments.cfg</code> 기준 실제 활성 인챈트 ${actCnt}종과 서버 비활성화(OFF) ${offCnt}종을 포함한 전체 ${DB.enchants.length}종의 최대 레벨, 획득 경로 및 바이트코드 실측 충돌·호환 규칙입니다.</p>
    </div>
    <div class="notice-box">
      <b>서버 핵심 충돌 · 호환 규칙 (바이트코드 실측)</b> —
      ① <b>방어 중복 허용</b>: 보호 + 4대 속성 보호 + Extra RPG 6대 방어 인챈트 전부 동시 가능.
      ② <b>MCDW 딜 증가(치명타·추가 사격·매복·발전기 등)</b> ↔ <b>MCDW 광역(약화·소용돌이·천둥·충격파 등)</b> 동시 불가 (그룹 내 1택).
      ③ <b>광휘(Radiance)</b>는 치명타와 호환되지만 광역 그룹·흡혈과 충돌.
      ④ <b>수호의 일격·관통 일격</b>은 충돌 없음 · <b>주문 가속(Haste)</b>은 전용 태그 무기만 가능(속삭이는 바람 불가).
    </div>
    <div class="toolbar">
      <div class="tool-row">
        <input id="eQ" class="local-search" type="search" value="${esc(STATE.e.q)}" placeholder="인챈트 이름, 영문명, 충돌 그룹, 효과 검색 (예: 치명타, 수호, 추가 사격, 약화, 관통, 구르기...)" />
        <select id="eSort" class="select-sm">
          <option value="tier" ${STATE.e.sort === 'tier' ? 'selected' : ''}>정렬: 중요도순</option>
          <option value="maxlv" ${STATE.e.sort === 'maxlv' ? 'selected' : ''}>정렬: 최대 레벨 높은 순</option>
          <option value="name" ${STATE.e.sort === 'name' ? 'selected' : ''}>정렬: 가나다순</option>
          <option value="mod" ${STATE.e.sort === 'mod' ? 'selected' : ''}>정렬: 모드별</option>
        </select>
      </div>
      <div id="eCats" class="tab-strip"></div>
      <div id="eChips" class="chip-strip"></div>
    </div>
    <div class="result-meta"><span id="eCnt"></span><span>카드를 선택하면 바이트코드 실측 충돌 규칙과 획득 경로 상세표가 열립니다.</span></div>
    <div id="eGrid" class="item-grid"></div>
    <div id="eMore"></div>
  `;
  $('eQ').oninput = (e) => { STATE.e.q = e.target.value; STATE.e.limit = 80; updateEnchantsList(); };
  $('eSort').onchange = (e) => { STATE.e.sort = e.target.value; STATE.e.limit = 80; updateEnchantsList(); };
  updateEnchantsList();
}

function updateEnchantsList() {
  $('eCats').innerHTML = E_CATS.map((c) => {
    const cnt = c.id === 'all' ? DB.enchants.length : DB.enchants.filter((e) => (e.disabled ? 'disabled' : e.cat) === c.id).length;
    return `<button class="f-tab ${STATE.e.cat === c.id ? 'active' : ''}" data-c="${c.id}">${c.label} <span class="cnt">${cnt}</span></button>`;
  }).join('');
  $('eCats').querySelectorAll('.f-tab').forEach((b) => (b.onclick = () => { STATE.e.cat = b.dataset.c; STATE.e.limit = 80; updateEnchantsList(); }));

  $('eChips').innerHTML = E_CHIPS.map((c) => `<button class="f-chip ${STATE.e.chip === c.id ? 'active' : ''}" data-ch="${c.id}">${c.label}</button>`).join('');
  $('eChips').querySelectorAll('.f-chip').forEach((b) => (b.onclick = () => { STATE.e.chip = b.dataset.ch; STATE.e.limit = 80; updateEnchantsList(); }));

  const kw = STATE.e.q.trim().toLowerCase();
  const list = DB.enchants
    .filter((e) => {
      const eCat = e.disabled ? 'disabled' : e.cat;
      if (STATE.e.cat !== 'all' && eCat !== STATE.e.cat) return false;
      if (STATE.e.chip === 'top' && e.tier_rank > 2) return false;
      if (STATE.e.chip === 'trade' && !e.tradeable) return false;
      if (STATE.e.chip === 'treasure' && !(e.treasure || (!e.discoverable && !e.disabled))) return false;
      if (STATE.e.chip === 'changed' && !e.has_server_change) return false;
      if (STATE.e.chip.startsWith('mod:') && (e.mod_chip || e.mod) !== STATE.e.chip.slice(4)) return false;
      if (kw) {
        const hay = [e.ko, e.en, e.id, e.mod, e.slot || e.target || '', e.desc, e.note || '', e.obtain || '', e.compat_group || '', e.synergy_note || '', ...(e.conflicts || [])].join(' ').toLowerCase();
        return kw.split(/\s+/).every((t) => hay.includes(t));
      }
      return true;
    })
    .sort((a, b) => {
      if (STATE.e.sort === 'maxlv') return b.max_lv - a.max_lv || a.tier_rank - b.tier_rank;
      if (STATE.e.sort === 'name') return a.ko.localeCompare(b.ko, 'ko');
      if (STATE.e.sort === 'mod') return a.mod.localeCompare(b.mod, 'ko') || a.tier_rank - b.tier_rank;
      return a.tier_rank - b.tier_rank || b.max_lv - a.max_lv || a.ko.localeCompare(b.ko, 'ko');
    });

  $('eCnt').innerHTML = `검색 결과: <b>${list.length}</b> / 전체 ${DB.enchants.length}종`;
  if (!list.length) {
    $('eGrid').innerHTML = `<div class="notice-box">조건에 일치하는 인챈트가 없습니다.</div>`;
    $('eMore').innerHTML = '';
    return;
  }
  const visible = list.slice(0, STATE.e.limit);
  $('eGrid').innerHTML = visible
    .map((e) => {
      const tCls = e.disabled || e.tier_rank === 6 ? 'red' : e.tier_rank === 1 ? 'gold' : e.tier_rank === 2 ? 'purple' : 'blue';
      const lootLv = e.loot_lv != null ? e.loot_lv : e.loot_max_lv;
      const lvBadge = e.disabled
        ? `<span class="tag red">비활성화</span>`
        : `<span class="tag teal">최대 Lv.${e.max_lv}${lootLv && lootLv !== e.max_lv ? ` (드롭 ${lootLv})` : ''}</span>`;
      const hasConf = !e.disabled && (e.conflicts || []).length > 0;
      const cgTag = e.compat_group && e.compat_group !== '일반 인챈트'
        ? `<span class="tag ${e.disabled ? 'red' : hasConf ? 'gold' : 'green'}">${esc(e.compat_group)}</span>`
        : '';
      return `
        <article class="item-card ${e.disabled ? 'off' : ''}" data-eid="${esc(e.id)}">
          <div class="ic-head">
            <div class="ic-titles">
              <div class="tag-row">
                <span class="tag ${tCls}">${esc(e.tier)}</span>
                <span class="tag">${esc(e.slot || e.target || '일반')}</span>
                ${lvBadge}
                ${cgTag}
              </div>
              <div class="ic-name">${esc(e.ko)}</div>
              <div class="ic-en">${esc(e.en)} · ${esc(e.mod_chip || e.mod)}${e.rarity ? ` · ${esc(e.rarity)}` : ''}</div>
            </div>
          </div>
          <div class="ic-desc full">${esc(e.desc)}</div>
          ${e.note ? `<div style="font-size:0.78rem;color:${e.disabled ? 'var(--red)' : 'var(--gold)'}">${esc(e.note)}</div>` : ''}
          <div class="ic-foot">
            <span>${esc(e.obtain || (e.disabled ? '서버 설정 비활성화' : '마법 부여대 / 상자 / 거래'))}</span>
            <span style="color:var(--accent);font-weight:700">호환·상세 →</span>
          </div>
        </article>`;
    })
    .join('');
  $('eGrid').querySelectorAll('.item-card').forEach((el) => (el.onclick = () => openArticle('enchant', el.dataset.eid)));
  renderLoadMore(
    'eMore',
    visible.length,
    list.length,
    80,
    () => { STATE.e.limit += 80; updateEnchantsList(); },
    () => { STATE.e.limit = list.length; updateEnchantsList(); }
  );
}

/* ---------- BOSSES ---------- */
const BS_ACTS = [
  { id: 0, label: '전체 보스' },
  { id: 1, label: '1막 · 오버월드' },
  { id: 2, label: '2막 · 네더 / 감옥' },
  { id: 3, label: '3막 · 엔드 / 상위' },
  { id: 4, label: '4막 · 공허 / 하스투르' },
];

function renderBosses(el) {
  el.innerHTML = `
    <div class="wiki-header">
      <h1 class="wiki-h1">보스 도감</h1>
      <p class="wiki-lead">Prominence II 서버 주요 보스 ${DB.bosses.length}종의 실측 체력(HP)·방어력·공격력(CEA 강화 반영), 권장·필수 요구 레벨, 소환 조건 및 드롭 확률표입니다.</p>
    </div>
    <div class="notice-box">
      <b>서버 보스 레벨 제한 (<code>boss_level_definitions.json5</code>)</b> — 대부분 보스는 권장 레벨이지만, <b>얼굴 없는 자 (Lv.50)</b>와 <b>하스투르 마구스 (Lv.60)</b> 2종은 <b>필수(Hard) 레벨 요구 보스</b>입니다. 보스 고유 무기 드롭률 상위: 하스투르 마구스 70% · 아라크네 50% · 옵시딜리스 40% · 엔더 드래곤 35%.
    </div>
    <div class="toolbar">
      <div class="tool-row">
        <input id="bsQ" class="local-search" type="search" value="${esc(STATE.bs.q)}" placeholder="보스 이름, 차원, 소환 아이템, 드롭템 검색 (예: 리치, 건틀릿, 아라크네, 하스투르, 군주의 혼, 드래곤...)" />
        <select id="bsSort" class="select-sm">
          <option value="act" ${STATE.bs.sort === 'act' ? 'selected' : ''}>정렬: 진행 순서(막/레벨순)</option>
          <option value="hp" ${STATE.bs.sort === 'hp' ? 'selected' : ''}>정렬: 체력(HP) 높은 순</option>
          <option value="lv" ${STATE.bs.sort === 'lv' ? 'selected' : ''}>정렬: 요구 레벨 높은 순</option>
          <option value="name" ${STATE.bs.sort === 'name' ? 'selected' : ''}>정렬: 가나다순</option>
        </select>
      </div>
      <div id="bsActs" class="tab-strip"></div>
    </div>
    <div class="result-meta"><span id="bsCnt"></span><span>카드를 선택하면 소환 방법, 전투 패턴, 드롭 확률표 및 관련 아이템 문서를 확인할 수 있습니다.</span></div>
    <div id="bsGrid" class="item-grid"></div>
  `;
  $('bsQ').oninput = (e) => { STATE.bs.q = e.target.value; updateBossesList(); };
  $('bsSort').onchange = (e) => { STATE.bs.sort = e.target.value; updateBossesList(); };
  updateBossesList();
}

function updateBossesList() {
  $('bsActs').innerHTML = BS_ACTS.map((a) => {
    const cnt = a.id === 0 ? DB.bosses.length : DB.bosses.filter((b) => b.act === a.id).length;
    return `<button class="f-tab ${STATE.bs.act === a.id ? 'active' : ''}" data-act="${a.id}">${a.label} <span class="cnt">${cnt}</span></button>`;
  }).join('');
  $('bsActs').querySelectorAll('.f-tab').forEach((btn) => (btn.onclick = () => { STATE.bs.act = Number(btn.dataset.act); updateBossesList(); }));

  const kw = STATE.bs.q.trim().toLowerCase();
  const list = DB.bosses
    .filter((b) => {
      if (STATE.bs.act && b.act !== STATE.bs.act) return false;
      if (kw) {
        const dropTxt = b.drops.map((d) => `${d.item} ${d.detail}`).join(' ');
        const hay = [b.ko, b.en, b.id, b.act_label, b.dim, b.structure, b.mod, b.summon_item_ko, b.summon_text, ...b.mechanics, dropTxt].join(' ').toLowerCase();
        return kw.split(/\s+/).every((t) => hay.includes(t));
      }
      return true;
    })
    .sort((a, b) => {
      if (STATE.bs.sort === 'hp') return b.hp_num - a.hp_num || a.act - b.act;
      if (STATE.bs.sort === 'lv') return b.boss_lv - a.boss_lv || b.hp_num - a.hp_num;
      if (STATE.bs.sort === 'name') return a.ko.localeCompare(b.ko, 'ko');
      return a.act - b.act || a.boss_lv - b.boss_lv || a.hp_num - b.hp_num;
    });

  $('bsCnt').innerHTML = `검색 결과: <b>${list.length}</b> / 전체 ${DB.bosses.length}종`;
  if (!list.length) {
    $('bsGrid').innerHTML = `<div class="notice-box">조건에 일치하는 보스가 없습니다.</div>`;
    return;
  }
  $('bsGrid').innerHTML = list
    .map((b) => {
      const aCls = b.act === 4 ? 'gold' : b.act === 3 ? 'purple' : b.act === 2 ? 'red' : 'blue';
      const lvTag = b.boss_lv > 0
        ? `<span class="tag ${b.hard_req ? 'red' : 'teal'}">${b.hard_req ? `필수 Lv.${b.boss_lv}` : `권장 Lv.${b.boss_lv}`}</span>`
        : '';
      const topDrop = b.drops[0] ? `${b.drops[0].item} (${b.drops[0].rate})` : '전리품 상세';
      return `
        <article class="item-card" data-bsid="${esc(b.id)}">
          <div class="ic-head">
            ${iconHtml(b.icon_id, '☠')}
            <div class="ic-titles">
              <div class="tag-row">
                <span class="tag ${aCls}">${esc(b.act_label)}</span>
                ${lvTag}
                <span class="tag">${esc(b.mod)}</span>
              </div>
              <div class="ic-name">${esc(b.ko)}</div>
              <div class="ic-en">${esc(b.en)} · ${esc(b.dim)}</div>
            </div>
          </div>
          <div class="ic-stats">
            <span class="st-chip">HP <b>${esc(b.hp)}</b></span>
            <span class="st-chip">방어 <b>${esc(b.armor)}</b></span>
            <span class="st-chip">공격 <b>${esc(b.dmg)}</b></span>
          </div>
          <div class="ic-desc">${esc(b.summon_text)}</div>
          <div class="ic-foot">
            <span>${esc(topDrop)}${b.summon_recipes.length ? ' · 조합법' : ''}</span>
            <span style="color:var(--accent);font-weight:700">문서 보기 →</span>
          </div>
        </article>`;
    })
    .join('');
  $('bsGrid').querySelectorAll('.item-card').forEach((el) => (el.onclick = () => openArticle('boss', el.dataset.bsid)));
}

/* ---------- BUILDS ---------- */
function renderBuilds(el) {
  const pills = [{ id: 'all', name: '전체 직업 (8)' }, ...DB.builds.map((b) => ({ id: b.id, name: b.name.split(' (')[0] }))];
  const shown = STATE.b.active === 'all' ? DB.builds : DB.builds.filter((b) => b.id === STATE.b.active);

  el.innerHTML = `
    <div class="wiki-header">
      <h1 class="wiki-h1">직업별 빌드 가이드</h1>
      <p class="wiki-lead">주요 8개 직업의 스탯 우선순위, 단계별 무기·방어구 성장 루트 및 핵심 인챈트 구성입니다. 장비·주문서·인챈트 이름을 클릭하면 해당 위키 문서로 바로 이동합니다.</p>
    </div>
    <div class="tab-strip" style="margin-bottom:16px">
      ${pills.map((p) => `<button class="f-tab ${STATE.b.active === p.id ? 'active' : ''}" data-bid="${p.id}">${esc(p.name)}</button>`).join('')}
    </div>
    ${shown
      .map((b) => {
        const sbLinks = b.spellbooks
          .map((sid) => {
            const sb = DB.byId.spellbook.get(sid);
            return sb ? `<button class="wiki-link" data-open="spellbook|${esc(sid)}">${esc(sb.ko)}</button>` : `<code>${esc(sid)}</code>`;
          })
          .join(' · ');
        const enLinks = b.enchants
          .map((eid) => {
            const en = DB.byId.enchant.get(eid);
            return en ? `<button class="f-chip" data-open="enchant|${esc(eid)}" style="color:var(--accent);border-color:var(--border)">${esc(en.ko)} (Lv.${en.max_lv})</button>` : '';
          })
          .join('');
        const wRows = b.weapons
          .map((w) => {
            const exists = DB.byId.weapon.has(w.id);
            const nm = exists ? `<button class="wiki-link" data-open="weapon|${esc(w.id)}">${esc(w.name)}</button>` : `<b>${esc(w.name)}</b>`;
            return `<tr><td style="white-space:nowrap"><span class="tag blue">${esc(w.stage)}</span></td><td>${nm}</td><td>${esc(w.note)}</td></tr>`;
          })
          .join('');
        const aRows = b.armors
          .map((a) => {
            const exists = DB.byId.armor.has(a.id);
            const nm = exists ? `<button class="wiki-link" data-open="armor|${esc(a.id)}">${esc(a.name)}</button>` : `<b>${esc(a.name)}</b>`;
            return `<tr><td style="white-space:nowrap"><span class="tag purple">${esc(a.stage)}</span></td><td>${nm}</td><td>${esc(a.note)}</td></tr>`;
          })
          .join('');
        return `
          <section class="build-card">
            <div class="build-head">
              <div>
                <div class="build-title">${esc(b.name)}</div>
                <div style="font-size:0.82rem;color:var(--muted)">${esc(b.role)} · 운용 난이도: ${esc(b.difficulty)}</div>
              </div>
              <div style="font-size:0.82rem">주문서: ${sbLinks}</div>
            </div>
            <p style="font-size:0.88rem;color:var(--text-2);margin-bottom:10px">${esc(b.summary)}</p>
            <div class="ic-stats" style="margin-bottom:8px">
              <span class="st-chip"><b>스탯 우선순위</b>: ${b.stats.map(esc).join(' → ')}</span>
              <span class="st-chip"><b>운명/특성</b>: ${esc(b.fate)}</span>
            </div>
            <h3 class="wiki-h3">무기 성장 루트</h3>
            <div class="table-wrap"><table class="wiki-table"><thead><tr><th>단계</th><th>무기</th><th>비고</th></tr></thead><tbody>${wRows}</tbody></table></div>
            <h3 class="wiki-h3">방어구 성장 루트</h3>
            <div class="table-wrap"><table class="wiki-table"><thead><tr><th>단계</th><th>방어구 세트</th><th>비고</th></tr></thead><tbody>${aRows}</tbody></table></div>
            <h3 class="wiki-h3">핵심 인챈트</h3>
            <div class="chip-strip">${enLinks}</div>
          </section>`;
      })
      .join('')}
  `;
  el.querySelectorAll('[data-bid]').forEach((btn) => (btn.onclick = () => { STATE.b.active = btn.dataset.bid; renderBuilds(el); }));
  el.querySelectorAll('[data-open]').forEach((btn) => {
    btn.onclick = () => {
      const [k, id] = btn.dataset.open.split('|');
      openArticle(k, id);
    };
  });
}

/* ---------- END REMASTERED 16 EYES ---------- */
function renderEyes(el) {
  const n = STATE.checkedEyes.size;
  const pct = Math.min(100, Math.round((n / 12) * 100));
  el.innerHTML = `
    <div class="wiki-header">
      <h1 class="wiki-h1">엔드의 눈 (End Remastered · 16종)</h1>
      <p class="wiki-lead">이 서버는 바닐라 엔더의 눈 사용이 비활성화되어 있으며(<code>ENABLE_EYE_OF_ENDER: false</code>), 아래 16종 중 서로 다른 12종류를 모아 엔드 포털 틀 12칸에 장착해야 합니다.</p>
    </div>

    <div class="eye-progress-bar">
      <div class="prog-head">
        <div><b>수집 진행도: ${n} / 12개</b> ${n >= 12 ? '<span class="tag green" style="margin-left:6px">엔드 포털 개방 조건 충족</span>' : `<span style="color:var(--muted);font-size:0.82rem">(남은 개수: ${12 - n}개 · 체크 내역 브라우저 자동 저장)</span>`}</div>
        <button class="bar-btn" id="resetEyesBtn">체크 초기화</button>
      </div>
      <div class="prog-track"><div class="prog-fill" style="width:${pct}%"></div></div>
    </div>

    <div class="item-grid">
      ${DB.eyes
        .map((eye) => {
          const chk = STATE.checkedEyes.has(eye.id);
          const dCls = eye.diff_rank === 1 ? 'green' : eye.diff_rank === 2 ? 'gold' : 'red';
          const mainRate = eye.drops[0] ? `${eye.drops[0].source} (${eye.drops[0].rate})` : '';
          return `
            <div class="eye-card ${chk ? 'checked' : ''}">
              <input type="checkbox" class="eye-chk" data-echk="${esc(eye.id)}" ${chk ? 'checked' : ''} aria-label="${esc(eye.ko)} 수집 완료" />
              <div style="flex:1;min-width:0;cursor:pointer" data-eopen="${esc(eye.id)}">
                <div class="ic-head">
                  ${iconHtml(eye.id, '◉', 'sm')}
                  <div class="ic-titles">
                    <div class="tag-row">
                      <span class="tag ${dCls}">${esc(eye.difficulty)}</span>
                      <span class="tag">${esc(eye.structure)}</span>
                    </div>
                    <div class="ic-name">${esc(eye.ko)} <span style="font-size:0.76rem;color:var(--muted);font-weight:500">${esc(eye.en)}</span></div>
                  </div>
                </div>
                <div style="font-size:0.81rem;color:var(--accent);font-weight:700;margin-top:6px">${esc(mainRate)}</div>
                <div style="font-size:0.79rem;color:var(--muted);margin-top:3px">${esc(eye.note)}</div>
              </div>
            </div>`;
        })
        .join('')}
    </div>
  `;
  $('resetEyesBtn').onclick = () => {
    STATE.checkedEyes.clear();
    saveEyes();
    renderEyes(el);
    showToast('수집 체크가 초기화되었습니다.');
  };
  el.querySelectorAll('[data-echk]').forEach((cb) => {
    cb.onchange = () => {
      if (cb.checked) STATE.checkedEyes.add(cb.dataset.echk);
      else STATE.checkedEyes.delete(cb.dataset.echk);
      saveEyes();
      renderEyes(el);
    };
  });
  el.querySelectorAll('[data-eopen]').forEach((d) => (d.onclick = () => openArticle('eye', d.dataset.eopen)));
}

/* ---------- SYSTEMS & PROBABILITY TABLES ---------- */
function renderSystems(el) {
  const S = DB.systems;
  el.innerHTML = `
    <div class="wiki-header">
      <h1 class="wiki-h1">강화 · 확률 · 핵심 시스템 데이터</h1>
      <p class="wiki-lead">서버 실제 설정 파일(<code>sortilege</code>, <code>zenith</code>, <code>tierify</code>, <code>extraspellattributes</code>, <code>simplyswords/loot.toml</code>)에서 추출한 정확한 확률표와 메커니즘 수치입니다.</p>
    </div>

    <h2 class="wiki-h2">1. 장비별 인챈트 슬롯 상한 (Sortilege) 및 호환 규칙</h2>
    <div class="table-wrap">
      <table class="wiki-table">
        <thead><tr><th>등급 분류</th><th>최대 슬롯</th><th>적용 대상</th><th>비고</th></tr></thead>
        <tbody>
          ${S.enchant_limits.map((r) => `<tr><td><b>${esc(r.tier)}</b></td><td><span class="tag gold">최대 ${r.limit}개</span></td><td>${esc(r.target)}</td><td>${esc(r.note)}</td></tr>`).join('')}
        </tbody>
      </table>
    </div>
    <div class="table-wrap">
      <table class="wiki-table">
        <thead><tr><th>호환 / 엔진 규칙</th><th>서버 적용 상태</th><th>설정 파일</th></tr></thead>
        <tbody>
          ${S.compat_rules.map((r) => `<tr><td><b>${esc(r.rule)}</b></td><td><span class="tag ${r.status.includes('불가') ? 'red' : 'green'}">${esc(r.status)}</span></td><td><code>${esc(r.source)}</code></td></tr>`).join('')}
        </tbody>
      </table>
    </div>

    <h2 class="wiki-h2">2. 모루 재련 (Tierify) 등급별 실제 확률표</h2>
    <div class="table-wrap">
      <table class="wiki-table">
        <thead><tr><th>재련 티어</th><th>필요 재료 및 수급처</th><th>일반</th><th>고급</th><th>희귀</th><th>영웅</th><th>전설</th><th>신화</th></tr></thead>
        <tbody>
          ${S.tierify_tiers
            .map(
              (t) => `<tr>
                <td><b>${esc(t.tier)}</b></td>
                <td><b>${esc(t.material)}</b><div style="font-size:0.75rem;color:var(--muted)">${esc(t.obtain)}</div></td>
                <td>${t.probs.Common}%</td>
                <td>${t.probs.Uncommon}%</td>
                <td>${t.probs.Rare}%</td>
                <td><b>${t.probs.Epic}%</b></td>
                <td><b style="color:var(--gold)">${t.probs.Legendary}%</b></td>
                <td><b style="color:var(--purple)">${t.probs.Mythic}%</b></td>
              </tr>`
            )
            .join('')}
        </tbody>
      </table>
    </div>
    <ul class="bullet-list">${S.tierify_notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>

    <h2 class="wiki-h2">3. Zenith 마법 부여 책장 스탯 및 인챈트 추출 · 제거 도구</h2>
    <div class="table-wrap">
      <table class="wiki-table">
        <thead><tr><th>책장 종류</th><th>에테르나 (레벨)</th><th>퀀타 (변동폭)</th><th>아르카나 (희귀도)</th><th>용도 · 비고</th></tr></thead>
        <tbody>
          ${S.zenith_shelves.map((sh) => `<tr><td><b>${esc(sh.name)}</b></td><td>${esc(sh.eterna)}</td><td>${esc(sh.quanta)}</td><td>${esc(sh.arcana)}</td><td>${esc(sh.note)}</td></tr>`).join('')}
        </tbody>
      </table>
    </div>
    ${S.zenith_tomes
      .map(
        (tm) => `
      <h3 class="wiki-h3">${esc(tm.name)}</h3>
      <div style="font-size:0.84rem;color:var(--text-2);margin-bottom:8px">${esc(tm.effect)}</div>
      ${tm.recipe.length ? renderSingleRecipe(tm.recipe[0], tm.name.split(' (')[0]) : ''}`
      )
      .join('')}

    <h2 class="wiki-h2">4. Simply Swords 고유 무기 보스별 드롭 확률 및 천장</h2>
    <div class="notice-box gold">
      <b>던전 상자 기본 확률 및 천장</b>: 고유 무기 기본 가중치 <b>${esc(S.simplyswords_pity.unique_chest_weight)}</b> · <b>${esc(S.simplyswords_pity.soft_pity_start)}</b> · <b>${esc(S.simplyswords_pity.hard_pity)}</b> / 룬 무기 <b>${esc(S.simplyswords_pity.runic_chest_weight)}</b><br/>
      <b>제외 상자</b>: ${esc(S.simplyswords_pity.excluded_chests)}
    </div>
    <div class="table-wrap">
      <table class="wiki-table">
        <thead><tr><th>보스 / 상자</th><th>고유 무기 드롭 확률</th><th>레지스트리 ID</th></tr></thead>
        <tbody>
          ${S.simplyswords_drops.map((d) => `<tr><td><b>${esc(d.source)}</b></td><td><span class="tag blue">${esc(d.rate)}</span></td><td><code>${esc(d.id)}</code></td></tr>`).join('')}
        </tbody>
      </table>
    </div>

    <h2 class="wiki-h2">5. 장신구 (Extra RPG) 및 재흡수 보호막 계산기</h2>
    <div class="table-wrap">
      <table class="wiki-table">
        <thead><tr><th>아이템 / 인챈트</th><th>슬롯</th><th>서버 실제 수치</th><th>작동 메커니즘</th></tr></thead>
        <tbody>
          ${S.trinkets.map((t) => `<tr><td><b>${esc(t.name)}</b></td><td>${esc(t.slot)}</td><td><span class="tag teal">${esc(t.stat)}</span></td><td>${esc(t.note)}</td></tr>`).join('')}
        </tbody>
      </table>
    </div>

    <div class="calc-box">
      <h3 style="font-size:0.94rem;font-weight:800;margin-bottom:10px">재흡수 (Reabsorption) 노란 하트 계산기</h3>
      <div class="calc-grid">
        <div class="calc-field">
          <label for="cFlat">방어구 기본 재흡수 합계 (고정치)</label>
          <input id="cFlat" type="number" min="0" max="200" value="0" />
        </div>
        <div class="calc-field">
          <label for="cWard">수호 (Warding) 4부위 레벨 총합</label>
          <input id="cWard" type="number" min="0" max="40" value="12" />
        </div>
        <div class="calc-field">
          <label for="cPct">장신구 배율 합계 (목걸이50 + 팔찌25 등 %)</label>
          <input id="cPct" type="number" min="0" max="300" value="50" />
        </div>
      </div>
      <div class="calc-out" id="cOut"></div>
    </div>
  `;

  const recalc = () => {
    const flat = Math.max(0, Number($('cFlat').value) || 0);
    const ward = Math.max(0, Number($('cWard').value) || 0);
    const pct = Math.max(0, Number($('cPct').value) || 0);
    const base = flat + ward;
    const total = +(base * (1 + pct / 100)).toFixed(1);
    const hearts = +(total / 2).toFixed(2);
    const regenPerSec = +(hearts * 0.25).toFixed(2);
    $('cOut').innerHTML =
      base === 0
        ? `기본 재흡수가 <b>0</b>이므로 배율(+${pct}%) 장신구를 착용해도 <b>노란 하트 0칸</b>입니다. 방어구 고정 재흡수 또는 <b>수호(Warding)</b> 인챈트가 먼저 필요합니다.`
        : `최종 재흡수: <b>${total}</b> → 최대 보호막 <b>노란 하트 ${hearts}칸</b> (4초 비피격 후 초당 <b>${regenPerSec}칸</b> 자동 재생)`;
  };
  ['cFlat', 'cWard', 'cPct'].forEach((id) => ($(id).oninput = recalc));
  recalc();
}

/* ---------- LATECOMER / CATCH-UP GUIDE ---------- */
function renderLatecomer(el) {
  const L = DB.latecomer;
  if (!L) {
    el.innerHTML = `<div class="notice-box">후발대 가이드 데이터를 불러오는 중입니다.</div>`;
    return;
  }
  const totalSteps = L.phases.reduce((s, p) => s + p.steps.length, 0);
  const doneCnt = STATE.checkedLc.size;
  const pct = totalSteps ? Math.min(100, Math.round((doneCnt / totalSteps) * 100)) : 0;

  el.innerHTML = `
    <div class="wiki-header">
      <h1 class="wiki-h1">🚀 후발대 가이드라인 (초고속 합류 루트)</h1>
      <p class="wiki-lead">${esc(L.intro)}</p>
    </div>

    <div class="eye-progress-bar">
      <div class="prog-head">
        <div>
          <b>후발대 합류 진행도: ${doneCnt} / ${totalSteps}단계 (${pct}%)</b>
          ${doneCnt >= totalSteps ? '<span class="tag green" style="margin-left:6px">엔드 레이드 전력 합류 완료</span>' : '<span style="color:var(--muted);font-size:0.82rem"> (체크 내역 브라우저 자동 저장)</span>'}
        </div>
        <button class="bar-btn" id="resetLcBtn">체크 초기화</button>
      </div>
      <div class="prog-track"><div class="prog-fill" style="width:${pct}%"></div></div>
    </div>

    <div class="notice-box gold">
      <b>핵심 요약 3줄</b> — ① 접속 직후 <b>금 16개 → 바즈 1티어 풀셋</b>, Lv.10 찍고 <b>다이아 16개 → 2티어 풀셋</b> 직구.
      ② 선발대와 <b>엔더 드래곤 1회 동행 처치</b>하면 바즈 <b>네더라이트 풀셋·파편·형판 상점</b>이 한 번에 열림.
      ③ 캔 고대 잔해는 화로 금지 → <b>TechReborn 분쇄기(×2~3) + Alloy Forgery 3티어(×2)</b>로 4배 증식!
    </div>

    <h2 class="wiki-h2">1. 단계별 합류 체크리스트 (Lv.1 → Lv.60 종결)</h2>
    ${L.phases
      .map((ph) => {
        const phDone = ph.steps.filter((st) => STATE.checkedLc.has(st.id)).length;
        return `
          <section class="lc-phase">
            <div class="lc-phase-head">
              <div>
                <div class="tag-row">
                  <span class="tag gold">${esc(ph.badge)}</span>
                  <span class="tag ${phDone === ph.steps.length ? 'green' : 'blue'}">${phDone} / ${ph.steps.length} 완료</span>
                </div>
                <div class="lc-phase-title">${esc(ph.title)}</div>
                <div class="lc-phase-goal">목표: ${esc(ph.goal)}</div>
              </div>
            </div>
            <div class="lc-steps">
              ${ph.steps
                .map((st) => {
                  const chk = STATE.checkedLc.has(st.id);
                  const linksHtml = (st.links || [])
                    .map((lk) =>
                      lk.open
                        ? `<button class="lc-link-btn" data-lcopen="${esc(lk.open)}">${esc(lk.label)} →</button>`
                        : `<button class="lc-link-btn" data-lcgo="${esc(lk.route)}">${esc(lk.label)} →</button>`
                    )
                    .join('');
                  return `
                    <div class="lc-step ${chk ? 'done' : ''}">
                      <input type="checkbox" class="eye-chk" data-lcchk="${esc(st.id)}" ${chk ? 'checked' : ''} aria-label="${esc(st.title)}" />
                      <div class="lc-step-body">
                        <div class="lc-step-title">${esc(st.title)}</div>
                        <div class="lc-step-detail">${esc(st.detail)}</div>
                        ${linksHtml ? `<div class="lc-links">${linksHtml}</div>` : ''}
                      </div>
                    </div>`;
                })
                .join('')}
            </div>
          </section>`;
      })
      .join('')}

    <h2 class="wiki-h2">2. 바즈 왕국(Kingdom of Vaaz) 후발대 필수 NPC 치트시트</h2>
    <div class="table-wrap">
      <table class="wiki-table">
        <thead><tr><th>NPC / 위치 좌표</th><th>해금 조건</th><th>핵심 직구 품목 (서버 실측)</th></tr></thead>
        <tbody>
          ${L.vaaz_cheatsheet
            .map(
              (v) => `
            <tr>
              <td><b>${esc(v.npc)}</b><div class="mono" style="font-size:0.74rem;color:var(--muted)">${esc(v.pos)}</div></td>
              <td style="white-space:nowrap"><span class="tag ${v.cond === '조건 없음' ? 'green' : v.cond.includes('Lv.10') ? 'blue' : 'gold'}">${esc(v.cond)}</span></td>
              <td>${esc(v.deal)}</td>
            </tr>`
            )
            .join('')}
        </tbody>
      </table>
    </div>

    <h2 class="wiki-h2">3. 네더라이트 · 경험치 · 재련 초고속 파밍 치트키</h2>
    <div class="table-wrap">
      <table class="wiki-table">
        <thead><tr><th>분야</th><th>서버 최단 루트 (실측 레시피/설정)</th></tr></thead>
        <tbody>
          ${L.farm_shortcuts.map((f) => `<tr><td style="white-space:nowrap"><b>${esc(f.topic)}</b></td><td>${esc(f.method)}</td></tr>`).join('')}
        </tbody>
      </table>
    </div>

    <h2 class="wiki-h2">4. 선발대에게 부탁하면 5시간 아끼는 도움 요청 6가지</h2>
    <div class="spec-panel" style="margin-bottom:20px">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px">
        <span style="font-size:0.84rem;color:var(--muted)">파티 채팅이나 디코에 바로 공유해 합류 준비를 단축하세요.</span>
        <button class="bar-btn" id="copyAskBtn">요약 복사</button>
      </div>
      <ul>${L.ask_veterans.map((x) => `<li style="margin-bottom:6px;line-height:1.6">${esc(x)}</li>`).join('')}</ul>
    </div>

    <h2 class="wiki-h2">5. 후발대가 100% 겪는 함정 · 절대 금지 실수 TOP 7</h2>
    <div class="pitfall-grid">
      ${L.pitfalls
        .map(
          (p) => `
        <div class="pitfall-card">
          <div class="pitfall-title">⚠ ${esc(p.title)}</div>
          <div class="pitfall-desc">${esc(p.desc)}</div>
        </div>`
        )
        .join('')}
    </div>
  `;

  $('resetLcBtn').onclick = () => {
    STATE.checkedLc.clear();
    saveLatecomer();
    renderLatecomer(el);
    showToast('후발대 체크리스트가 초기화되었습니다.');
  };
  $('copyAskBtn').onclick = () => {
    const txt = '[진지팟 후발대 합류 요청]\n' + L.ask_veterans.map((x, i) => `${i + 1}. ${x}`).join('\n');
    copyText(txt, '선발대 도움 요청 리스트가 복사되었습니다.');
  };
  el.querySelectorAll('[data-lcchk]').forEach((cb) => {
    cb.onchange = () => {
      if (cb.checked) STATE.checkedLc.add(cb.dataset.lcchk);
      else STATE.checkedLc.delete(cb.dataset.lcchk);
      saveLatecomer();
      renderLatecomer(el);
    };
  });
  el.querySelectorAll('[data-lcopen]').forEach((b) => {
    b.onclick = () => {
      const [k, id] = b.dataset.lcopen.split('|');
      openArticle(k, id);
    };
  });
  el.querySelectorAll('[data-lcgo]').forEach((b) => (b.onclick = () => navigate(b.dataset.lcgo)));
}

/* ---------- BOOKMARKS ---------- */
function renderBookmarks(el) {
  const items = [...STATE.bookmarks]
    .map((key) => {
      const [kind, id] = key.split('|');
      const obj = DB.byId[kind]?.get(id);
      return obj ? { kind, id, obj } : null;
    })
    .filter(Boolean);

  const kindLbl = { weapon: '무기', armor: '방어구', trinket: '장신구', spellbook: '주문서', enchant: '인챈트', eye: '엔드의 눈', boss: '보스' };

  el.innerHTML = `
    <div class="wiki-header">
      <h1 class="wiki-h1">북마크 (${items.length})</h1>
      <p class="wiki-lead">문서 상단의 '저장' 버튼을 눌러 추가한 위키 항목입니다. 현재 브라우저에 자동 저장됩니다.</p>
    </div>
    ${
      !items.length
        ? `<div class="notice-box">저장된 북마크가 없습니다. 보스·무기·방어구·주문서·인챈트 문서를 열고 상단의 <b>☆ 저장</b> 버튼을 누르면 여기에 표시됩니다.</div>`
        : `<div class="item-grid">${items
            .map(
              ({ kind, id, obj }) => `
            <article class="item-card" data-bmopen="${esc(kind)}|${esc(id)}">
              <div class="ic-head">
                ${iconHtml(obj.icon_id || id, '★', 'sm')}
                <div class="ic-titles">
                  <div class="tag-row"><span class="tag gold">${kindLbl[kind]}</span></div>
                  <div class="ic-name">${esc(obj.ko)}</div>
                  <div class="ic-en">${esc(obj.en || '')}</div>
                </div>
              </div>
              <div class="ic-desc">${esc(obj.summary || obj.desc || obj.note || obj.summon_text || '')}</div>
            </article>`
            )
            .join('')}</div>`
    }
  `;
  el.querySelectorAll('[data-bmopen]').forEach((c) => {
    c.onclick = () => {
      const [k, id] = c.dataset.bmopen.split('|');
      openArticle(k, id);
    };
  });
}

/* ==================== Wiki Article Detail Modal ==================== */
function openArticle(kind, id, pushHash = true) {
  const obj = DB.byId[kind]?.get(id);
  if (!obj) return;
  STATE.currentArticle = { kind, id };
  if (pushHash) history.replaceState(null, '', `#${kind}/${encodeURIComponent(id)}`);

  const bmKey = `${kind}|${id}`;
  const isBm = STATE.bookmarks.has(bmKey);
  const bmBtn = $('articleBm');
  bmBtn.textContent = isBm ? '★ 저장됨' : '☆ 저장';
  bmBtn.classList.toggle('saved', isBm);

  const kindLabel = { weapon: '무기 도감', armor: '방어구 도감', trinket: '장신구 도감', spellbook: '주문서 도감', enchant: '인챈트 도감', eye: '엔드의 눈', boss: '보스 도감' }[kind];
  $('articleCrumb').textContent = `${kindLabel} / ${obj.ko}`;

  const body = $('articleBody');

  if (kind === 'weapon') {
    const recHtml = obj.recipes.length
      ? obj.recipes.map((r) => renderSingleRecipe(r, obj.ko)).join('')
      : `<div class="notice-box">별도의 제작대 조합법이 없는 드롭·보상·거래 전용 무기입니다.</div>`;
    const giveCmd = `/give @s ${obj.id}`;
    const effVal = obj.eff_dps || obj.dps || 0;
    const cmStr = obj.combo_mult && obj.combo_mult !== 1 ? `×${obj.combo_mult}${obj.combo_hits ? ` (${obj.combo_hits}타 평균)` : ''}` : '×1.0 (표준)';
    body.innerHTML = `
      <div class="article-top">
        <div>
          <div class="tag-row">
            ${tierPill(obj.tier_grade, obj.tier)}
            <span class="tag">${esc(obj.category_label)}</span>
            <span class="tag teal">인챈트 최대 ${obj.enchant_limit}개</span>
            ${obj.stage ? `<span class="tag blue">${esc(obj.stage)}</span>` : ''}
          </div>
          <h2 class="article-title">${esc(obj.ko)}</h2>
          <div class="article-en">${esc(obj.en)}</div>
          <p class="article-summary">${esc(obj.summary)}</p>
          <div class="tier-analysis-box">
            <div class="tier-analysis-head">
              ${tierPill(obj.tier_grade, `${obj.tier_grade || ''} 등급`, true)}
              ${obj.tier_score ? `<span class="tag gold">종합 ${obj.tier_score}점</span>` : ''}
              ${obj.spell_compat ? `<span class="tag ${obj.spell_compat.includes('호환') ? 'green' : ''}">${esc(obj.spell_compat)}</span>` : ''}
            </div>
            <div class="tier-analysis-text">${esc(obj.tier_analysis || obj.summary)}</div>
          </div>
        </div>
        <aside class="infobox">
          <div class="infobox-head">
            ${iconHtml(obj.id, '⚔', 'lg')}
            <div><div class="infobox-title">${esc(obj.ko)}</div><div class="infobox-id mono">${esc(obj.id)}</div></div>
          </div>
          <table>
            <tr><th>티어 / 단계</th><td>${esc(obj.tier)} (${esc(obj.stage || '-')})</td></tr>
            <tr><th>무기 종류</th><td>${esc(obj.wtype)} (${esc(obj.handed)})</td></tr>
            <tr><th>공격력</th><td>${esc(obj.dmg)}</td></tr>
            <tr><th>공격 속도</th><td>${esc(obj.spd)}</td></tr>
            ${effVal > 0 ? `<tr><th>실효 DPS</th><td><b>${effVal}</b>${obj.dps && obj.dps !== effVal ? ` (단순 ${obj.dps})` : ''}</td></tr>` : ''}
            ${obj.combo_mult ? `<tr><th>콤보 배율</th><td>${esc(cmStr)}</td></tr>` : ''}
            ${obj.range > 0 ? `<tr><th>사거리</th><td>${obj.range} 블록</td></tr>` : ''}
            ${obj.school ? `<tr><th>속성 / 계열</th><td>${esc(obj.school)}</td></tr>` : ''}
            <tr><th>인챈트 상한</th><td>최대 ${obj.enchant_limit}개</td></tr>
          </table>
        </aside>
      </div>
      <div class="article-sec">
        <h3>고유 능력 및 스킬 수치</h3>
        <ul class="bullet-list">${obj.abilities.map((a) => `<li>${esc(a)}</li>`).join('')}</ul>
      </div>
      <div class="article-sec"><h3>조합법 (서버 실제 레시피)</h3>${recHtml}</div>
      <div class="article-sec"><h3>획득처 · 드롭 확률 · NPC 거래</h3>${renderDropsAndTradesTable(obj.drops, obj.trades, obj.obtain)}</div>
      <details class="admin-details">
        <summary>관리자 테스트용 지급 명령어</summary>
        <div class="cmd-row"><code class="cmd-code">${esc(giveCmd)}</code><button class="bar-btn" id="artCopyCmd">복사</button></div>
      </details>
    `;
    $('artCopyCmd').onclick = () => copyText(giveCmd, '/give 명령어 복사 완료');
  } else if (kind === 'armor') {
    const totalMats = {};
    for (const pr of obj.piece_recipes) {
      const r = pr.recipe;
      if (r.materials) {
        for (const m of r.materials) {
          totalMats[m.name] = (totalMats[m.name] || 0) + m.count;
        }
      } else if (r.type === 'smithing') {
        if (r.template) totalMats[r.template.name] = (totalMats[r.template.name] || 0) + 1;
        if (r.addition) totalMats[r.addition.name] = (totalMats[r.addition.name] || 0) + 1;
      }
    }
    const totalHtml = Object.keys(totalMats).length
      ? `<div class="notice-box"><b>풀세트 총 필요 재료</b>: ${Object.entries(totalMats)
          .map(([k, v]) => `${esc(k)} <b>×${v}</b>`)
          .join(' · ')}</div>`
      : '';

    const giveCmd = obj.pieces.map((p) => `/give @s ${p}`).join('\n');
    body.innerHTML = `
      <div class="article-top">
        <div>
          <div class="tag-row">
            ${tierPill(obj.tier_grade, obj.tier)}
            <span class="tag">${esc(obj.category_label)}</span>
            <span class="tag teal">인챈트 최대 ${obj.enchant_limit}개</span>
            ${obj.stage ? `<span class="tag blue">${esc(obj.stage)}</span>` : ''}
          </div>
          <h2 class="article-title">${esc(obj.ko)}</h2>
          <div class="article-en">${esc(obj.en)}</div>
          <p class="article-summary">${esc(obj.summary)}</p>
          <div class="tier-analysis-box">
            <div class="tier-analysis-head">
              ${tierPill(obj.tier_grade, `${obj.tier_grade || ''} 등급`, true)}
              ${obj.tier_score ? `<span class="tag gold">종합 ${obj.tier_score}점</span>` : ''}
              ${obj.stage ? `<span class="tag">${esc(obj.stage)}</span>` : ''}
            </div>
            <div class="tier-analysis-text">${esc(obj.tier_analysis || obj.summary)}</div>
          </div>
        </div>
        <aside class="infobox">
          <div class="infobox-head">
            ${iconHtml(obj.id, '🛡', 'lg')}
            <div><div class="infobox-title">${esc(obj.ko)}</div><div class="infobox-id mono">${esc(obj.id)}</div></div>
          </div>
          <table>
            <tr><th>티어 / 단계</th><td>${esc(obj.tier)} (${esc(obj.stage || '-')})</td></tr>
            <tr><th>풀세트 방어력</th><td>${esc(obj.armor_str)}</td></tr>
            <tr><th>방어 강도</th><td>${esc(obj.toughness)}</td></tr>
            <tr><th>핵심 스탯</th><td>${esc(obj.stat_summary)}</td></tr>
            <tr><th>인챈트 상한</th><td>부위당 최대 ${obj.enchant_limit}개</td></tr>
          </table>
        </aside>
      </div>
      <div class="article-sec">
        <h3>세트 효과 및 부위별 상세 수치</h3>
        <ul class="bullet-list">${obj.details.map((d) => `<li>${esc(d)}</li>`).join('')}</ul>
      </div>
      <div class="article-sec">
        <h3>부위별 조합법 (서버 실제 레시피)</h3>
        ${
          obj.piece_recipes.length
            ? `${totalHtml}<div class="piece-tabs" id="arPieceTabs"></div><div id="arPieceRec"></div>`
            : `<div class="notice-box">제작대 조합법이 없는 태초의 대장간 · 보스 보상 · NPC 교환 전용 방어구입니다.</div>`
        }
      </div>
      <div class="article-sec"><h3>획득처 · NPC 거래 · 던전 드롭 확률</h3>${renderDropsAndTradesTable(obj.drops, obj.trades, obj.obtain)}</div>
      <details class="admin-details">
        <summary>관리자 테스트용 지급 명령어 (${obj.pieces.length}부위)</summary>
        <div class="cmd-row"><code class="cmd-code">${esc(giveCmd)}</code><button class="bar-btn" id="artCopyCmd">복사</button></div>
      </details>
    `;
    if (obj.piece_recipes.length) {
      let curIdx = 0;
      const drawPiece = () => {
        $('arPieceTabs').innerHTML = obj.piece_recipes
          .map((pr, idx) => `<button class="f-tab ${idx === curIdx ? 'active' : ''}" data-pi="${idx}">${esc(pr.piece_ko)}</button>`)
          .join('');
        $('arPieceTabs').querySelectorAll('.f-tab').forEach((b) => (b.onclick = () => { curIdx = Number(b.dataset.pi); drawPiece(); }));
        const pr = obj.piece_recipes[curIdx];
        $('arPieceRec').innerHTML = renderSingleRecipe(pr.recipe, pr.piece_ko);
      };
      drawPiece();
    }
    $('artCopyCmd').onclick = () => copyText(giveCmd, '/give 명령어 복사 완료');
  } else if (kind === 'trinket') {
    const recHtml = obj.recipes.length
      ? obj.recipes.map((r) => renderSingleRecipe(r, obj.ko)).join('')
      : `<div class="notice-box">별도의 제작대 조합법이 없는 던전 상자 · 보스 · 퀘스트 보상 전용 장신구입니다.</div>`;
    const giveCmd = `/give @s ${obj.id}`;
    body.innerHTML = `
      <div class="article-top">
        <div>
          <div class="tag-row">
            ${tierPill(obj.tier_grade, obj.tier)}
            <span class="tag blue">${esc(obj.slot_label)}</span>
            <span class="tag">${esc(obj.mod)}</span>
            <span class="tag teal">${esc(obj.stage)}</span>
          </div>
          <h2 class="article-title">${esc(obj.ko)}</h2>
          <div class="article-en">${esc(obj.en)} · <code>${esc(obj.id)}</code></div>
          <p class="article-summary">${esc(obj.summary)}</p>
          <div class="tier-analysis-box">
            <div class="tier-analysis-head">
              ${tierPill(obj.tier_grade, `${obj.tier_grade} 등급`, true)}
              <span class="tag">${esc(obj.stage)}</span>
              ${(obj.builds || []).map((b) => `<span class="tag purple">${esc(b)}</span>`).join('')}
            </div>
            <div class="tier-analysis-text">${esc(obj.tier_analysis)}</div>
          </div>
        </div>
        <aside class="infobox">
          <div class="infobox-head">
            ${iconHtml(obj.id, '💍', 'lg')}
            <div><div class="infobox-title">${esc(obj.ko)}</div><div class="infobox-id mono">${esc(obj.id)}</div></div>
          </div>
          <table>
            <tr><th>티어 등급</th><td>${esc(obj.tier)}</td></tr>
            <tr><th>장착 슬롯</th><td>${esc(obj.slot_label)}</td></tr>
            <tr><th>핵심 수치</th><td>${esc(obj.stats)}</td></tr>
            <tr><th>추천 단계</th><td>${esc(obj.stage)}</td></tr>
            <tr><th>출처 모드</th><td>${esc(obj.mod)}</td></tr>
          </table>
        </aside>
      </div>
      <div class="article-sec">
        <h3>상세 능력 및 실전 운용</h3>
        <ul class="bullet-list">${obj.abilities.map((a) => `<li>${esc(a)}</li>`).join('')}</ul>
      </div>
      <div class="article-sec"><h3>조합법 (서버 실제 레시피)</h3>${recHtml}</div>
      <div class="article-sec"><h3>획득처 · 드롭 확률 · 거래</h3>${renderDropsAndTradesTable(obj.drops, obj.trades, obj.obtain)}</div>
      <details class="admin-details">
        <summary>관리자 테스트용 지급 명령어</summary>
        <div class="cmd-row"><code class="cmd-code">${esc(giveCmd)}</code><button class="bar-btn" id="artCopyCmd">복사</button></div>
      </details>
    `;
    $('artCopyCmd').onclick = () => copyText(giveCmd, '/give 명령어 복사 완료');
  } else if (kind === 'spellbook') {
    const recHtml = obj.recipes.length
      ? obj.recipes.map((r) => renderSingleRecipe(r, obj.ko)).join('')
      : `<div class="notice-box">${esc(obj.obtain)}</div>`;
    const giveCmd = `/give @s ${obj.id}`;
    body.innerHTML = `
      <div class="article-top">
        <div>
          <div class="tag-row">
            <span class="tag gold">${esc(obj.tier_label)}</span>
            <span class="tag">${esc(obj.role)}</span>
            ${obj.diff ? `<span class="tag">난이도: ${esc(obj.diff)}</span>` : ''}
          </div>
          <h2 class="article-title">${esc(obj.ko)}</h2>
          <div class="article-en">${esc(obj.en)}</div>
          <p class="article-summary">${esc(obj.summary)}</p>
        </div>
        <aside class="infobox">
          <div class="infobox-head">
            ${iconHtml(obj.id, '📖', 'lg')}
            <div><div class="infobox-title">${esc(obj.ko)}</div><div class="infobox-id mono">${esc(obj.id)}</div></div>
          </div>
          <table>
            <tr><th>등급</th><td>${esc(obj.tier_label)}</td></tr>
            <tr><th>직업 / 계열</th><td>${esc(obj.role)}</td></tr>
            <tr><th>수록 스킬</th><td>${obj.spells.length}종</td></tr>
            <tr><th>룬 소모</th><td>무료 (서버 설정)</td></tr>
          </table>
        </aside>
      </div>
      <div class="article-sec">
        <h3>수록 스킬 상세 수치 (서버 실측)</h3>
        <div class="spell-grid">
          ${obj.spells
            .map(
              (sp) => `
            <div class="spell-card">
              <div class="tag-row"><span class="tag blue">${esc(sp.school)}</span><span class="tag">쿨타임 ${esc(sp.cd)}</span></div>
              <div class="spell-title">${esc(sp.name)}</div>
              <div class="ic-stats">${sp.metrics.map((m) => `<span class="st-chip">${esc(m)}</span>`).join('')}</div>
              <div class="spell-desc">${esc(sp.desc)}</div>
            </div>`
            )
            .join('')}
        </div>
      </div>
      <div class="article-sec"><h3>제작 및 획득 방법</h3>${recHtml}</div>
      ${obj.trades.length ? `<div class="article-sec"><h3>NPC 거래</h3>${renderDropsAndTradesTable([], obj.trades, '')}</div>` : ''}
      <details class="admin-details">
        <summary>관리자 테스트용 지급 명령어</summary>
        <div class="cmd-row"><code class="cmd-code">${esc(giveCmd)}</code><button class="bar-btn" id="artCopyCmd">복사</button></div>
      </details>
    `;
    $('artCopyCmd').onclick = () => copyText(giveCmd, '/give 명령어 복사 완료');
  } else if (kind === 'enchant') {
    const maxCmd = `/give @s minecraft:enchanted_book{StoredEnchantments:[{id:"${obj.id}",lvl:${obj.max_lv || 1}s}]}`;
    const lootLv = obj.loot_lv != null ? obj.loot_lv : obj.loot_max_lv;
    const confs = obj.conflicts || [];
    const compatHtml = `
      <div class="compat-box">
        <div class="compat-row">
          <span class="tag ${obj.disabled ? 'red' : confs.length ? 'gold' : 'green'}">${esc(obj.compat_group || '일반 인챈트')}</span>
          <span style="font-size:0.8rem;color:var(--muted)">서버 실제 바이트코드 · 컨피그 검증 기준</span>
        </div>
        ${
          confs.length
            ? `<ul class="compat-conflicts">${confs.map((c) => `<li>✕ 충돌/제약: ${esc(c)}</li>`).join('')}</ul>`
            : `<div style="font-size:0.82rem;color:var(--green);font-weight:700">✓ 주요 전투 인챈트와 충돌 없음</div>`
        }
        ${obj.synergy_note ? `<div class="compat-synergy"><b>실전 시너지 · 서버 규칙:</b> ${esc(obj.synergy_note)}</div>` : ''}
      </div>`;
    body.innerHTML = `
      <div class="article-top">
        <div>
          <div class="tag-row">
            <span class="tag ${obj.disabled ? 'red' : 'gold'}">${esc(obj.tier)}</span>
            <span class="tag">${esc(obj.slot || obj.target || '일반')}</span>
            <span class="tag">${esc(obj.mod)}</span>
          </div>
          <h2 class="article-title">${esc(obj.ko)}</h2>
          <div class="article-en">${esc(obj.en)} · <code>${esc(obj.id)}</code></div>
          <p class="article-summary">${esc(obj.desc)}</p>
          ${obj.note ? `<div class="notice-box ${obj.disabled ? 'warn' : 'gold'}" style="margin-top:12px">${esc(obj.note)}</div>` : ''}
        </div>
        <aside class="infobox">
          <div class="infobox-head">
            <div class="px-frame lg"><span class="px-fallback">${obj.disabled ? '⛔' : '✦'}</span></div>
            <div><div class="infobox-title">${esc(obj.ko)}</div><div class="infobox-id mono">${esc(obj.id)}</div></div>
          </div>
          <table>
            <tr><th>서버 최대 레벨</th><td>${obj.disabled ? '비활성화 (OFF)' : `Lv.${obj.max_lv}`}</td></tr>
            ${!obj.disabled && lootLv ? `<tr><th>상자 드롭 최대</th><td>Lv.${lootLv}</td></tr>` : ''}
            <tr><th>희귀도</th><td>${esc(obj.rarity || '-')}</td></tr>
            <tr><th>적용 부위</th><td>${esc(obj.slot || obj.target || '-')}</td></tr>
            <tr><th>호환 그룹</th><td>${esc(obj.compat_group || '일반')}</td></tr>
            <tr><th>출처 모드</th><td>${esc(obj.mod)}</td></tr>
          </table>
        </aside>
      </div>
      <div class="article-sec">
        <h3>호환 · 충돌 규칙 (서버 바이트코드 실측)</h3>
        ${compatHtml}
      </div>
      <div class="article-sec">
        <h3>획득 경로 상세 (Zenith 서버 실제 설정)</h3>
        <div class="table-wrap">
          <table class="wiki-table">
            <thead><tr><th>마법 부여대</th><th>던전 상자 루팅</th><th>사서 주민 거래</th><th>고서 분해 (Scrap)</th><th>보물 전용</th></tr></thead>
            <tbody>
              <tr>
                <td><span class="tag ${!obj.disabled && obj.discoverable && !obj.treasure ? 'green' : 'red'}">${!obj.disabled && obj.discoverable && !obj.treasure ? '가능' : '불가'}</span></td>
                <td><span class="tag ${!obj.disabled && obj.lootable ? 'green' : 'red'}">${!obj.disabled && obj.lootable ? '가능' : '불가'}</span></td>
                <td><span class="tag ${!obj.disabled && obj.tradeable ? 'green' : 'red'}">${!obj.disabled && obj.tradeable ? '가능' : '불가'}</span></td>
                <td><span class="tag ${!obj.disabled && obj.scrappable ? 'green' : 'red'}">${!obj.disabled && obj.scrappable ? '가능' : '불가'}</span></td>
                <td><span class="tag ${obj.treasure ? 'gold' : ''}">${obj.treasure ? '예 (보물 전용)' : '아니오'}</span></td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
      ${
        !obj.disabled
          ? `<details class="admin-details">
              <summary>관리자 테스트용 마법책 지급 (Lv.${obj.max_lv})</summary>
              <div class="cmd-row"><code class="cmd-code">${esc(maxCmd)}</code><button class="bar-btn" id="artCopyCmd">복사</button></div>
            </details>`
          : ''
      }
    `;
    if (!obj.disabled) $('artCopyCmd').onclick = () => copyText(maxCmd, '마법책 명령어 복사 완료');
  } else if (kind === 'eye') {
    const recHtml = obj.recipes.length ? obj.recipes.map((r) => renderSingleRecipe(r, obj.ko)).join('') : '';
    const giveCmd = `/give @s ${obj.id}`;
    body.innerHTML = `
      <div class="article-top">
        <div>
          <div class="tag-row">
            <span class="tag blue">End Remastered</span>
            <span class="tag gold">난이도: ${esc(obj.difficulty)}</span>
          </div>
          <h2 class="article-title">${esc(obj.ko)}</h2>
          <div class="article-en">${esc(obj.en)} · <code>${esc(obj.id)}</code></div>
          <p class="article-summary">${esc(obj.note)}</p>
        </div>
        <aside class="infobox">
          <div class="infobox-head">
            ${iconHtml(obj.id, '◉', 'lg')}
            <div><div class="infobox-title">${esc(obj.ko)}</div><div class="infobox-id mono">${esc(obj.id)}</div></div>
          </div>
          <table>
            <tr><th>주요 위치/나침반</th><td><code>${esc(obj.structure)}</code></td></tr>
            <tr><th>획득 난이도</th><td>${esc(obj.difficulty)}</td></tr>
            <tr><th>중복 장착</th><td>불가 (12종 상이 필요)</td></tr>
          </table>
        </aside>
      </div>
      <div class="article-sec"><h3>드롭 확률 및 획득 경로 (서버 실측)</h3>${renderDropsAndTradesTable(obj.drops, [], '')}</div>
      ${recHtml ? `<div class="article-sec"><h3>조합 / 주입 레시피</h3>${recHtml}</div>` : ''}
      <details class="admin-details">
        <summary>관리자 테스트용 지급 명령어</summary>
        <div class="cmd-row"><code class="cmd-code">${esc(giveCmd)}</code><button class="bar-btn" id="artCopyCmd">복사</button></div>
      </details>
    `;
    $('artCopyCmd').onclick = () => copyText(giveCmd, '/give 명령어 복사 완료');
  } else if (kind === 'boss') {
    const aCls = obj.act === 4 ? 'gold' : obj.act === 3 ? 'purple' : obj.act === 2 ? 'red' : 'blue';
    const lvStr = obj.boss_lv > 0
      ? (obj.hard_req ? `필수 Lv.${obj.boss_lv} (Hard 제한)` : `권장 Lv.${obj.boss_lv}`)
      : '레벨 제한 없음';
    const recHtml = obj.summon_recipes.length
      ? obj.summon_recipes.map((r) => renderSingleRecipe(r, obj.summon_item_ko || obj.summon_item)).join('')
      : '';
    const dropRows = obj.drops
      .map((d) => {
        let itemCell = `<b>${esc(d.item)}</b>`;
        if (d.link && d.link.includes('|')) {
          const [lk, lid] = d.link.split('|');
          if (DB.byId[lk]?.has(lid)) {
            itemCell = `<button class="wiki-link" data-open="${esc(d.link)}">${esc(d.item)}</button>`;
          }
        }
        return `
          <tr>
            <td>${itemCell}</td>
            <td><span class="tag blue">${esc(d.rate)}</span></td>
            <td>${esc(d.detail || '')}</td>
          </tr>`;
      })
      .join('');
    const summonCmd = `/summon ${obj.id}`;
    const hasStructCmd = /^[a-z0-9_.-]+:[a-z0-9_./-]+$/.test(obj.structure || '');
    const locateCmd = hasStructCmd ? `/locate structure ${obj.structure}` : '';

    body.innerHTML = `
      <div class="article-top">
        <div>
          <div class="tag-row">
            <span class="tag ${aCls}">${esc(obj.act_label)}</span>
            ${obj.boss_lv > 0 ? `<span class="tag ${obj.hard_req ? 'red' : 'teal'}">${obj.hard_req ? `필수 Lv.${obj.boss_lv}` : `권장 Lv.${obj.boss_lv}`}</span>` : ''}
            <span class="tag">${esc(obj.mod)}</span>
          </div>
          <h2 class="article-title">${esc(obj.ko)}</h2>
          <div class="article-en">${esc(obj.en)} · <code>${esc(obj.id)}</code></div>
          <p class="article-summary">${esc(obj.summon_text)}</p>
          ${
            obj.hard_req
              ? `<div class="notice-box warn" style="margin-top:12px"><b>필수 요구 레벨 제한 (boss_level_definitions.json5)</b> — 플레이어 레벨 <b>Lv.${obj.boss_lv}</b> 미만일 경우 정상 공략/전투가 제한되는 필수(Hard) 요구 레벨 보스입니다.</div>`
              : ''
          }
        </div>
        <aside class="infobox">
          <div class="infobox-head">
            ${iconHtml(obj.icon_id, '☠', 'lg')}
            <div><div class="infobox-title">${esc(obj.ko)}</div><div class="infobox-id mono">${esc(obj.id)}</div></div>
          </div>
          <table>
            <tr><th>진행 단계</th><td>${esc(obj.act_label)}</td></tr>
            <tr><th>출현 차원</th><td>${esc(obj.dim)}</td></tr>
            <tr><th>구조물 / 위치</th><td><code>${esc(obj.structure)}</code></td></tr>
            <tr><th>요구 레벨</th><td>${esc(lvStr)}</td></tr>
            <tr><th>체력 (HP)</th><td><b>${esc(obj.hp)}</b></td></tr>
            <tr><th>방어력</th><td>${esc(obj.armor)}</td></tr>
            <tr><th>공격력</th><td>${esc(obj.dmg)}</td></tr>
            <tr><th>출처 모드</th><td>${esc(obj.mod)}</td></tr>
          </table>
        </aside>
      </div>
      ${recHtml ? `<div class="article-sec"><h3>소환 아이템 조합법 (${esc(obj.summon_item_ko || obj.summon_item)})</h3>${recHtml}</div>` : ''}
      <div class="article-sec">
        <h3>전투 패턴 및 공략 포인트</h3>
        <ul class="bullet-list">${obj.mechanics.map((m) => `<li>${esc(m)}</li>`).join('')}</ul>
      </div>
      <div class="article-sec">
        <h3>드롭 아이템 및 확률표 (서버 실측)</h3>
        <div class="table-wrap">
          <table class="wiki-table">
            <thead><tr><th>드롭 아이템 / 보상</th><th>드롭 확률 / 수량</th><th>세부 조건 · 비고</th></tr></thead>
            <tbody>${dropRows}</tbody>
          </table>
        </div>
      </div>
      <details class="admin-details">
        <summary>관리자 테스트용 명령어 (소환${hasStructCmd ? ' · 구조물 탐색' : ''})</summary>
        ${hasStructCmd ? `<div class="cmd-row" style="margin-bottom:6px"><code class="cmd-code">${esc(locateCmd)}</code><button class="bar-btn" id="artCopyLoc">복사</button></div>` : ''}
        <div class="cmd-row"><code class="cmd-code">${esc(summonCmd)}</code><button class="bar-btn" id="artCopyCmd">복사</button></div>
      </details>
    `;
    $('artCopyCmd').onclick = () => copyText(summonCmd, '/summon 명령어 복사 완료');
    if (hasStructCmd && $('artCopyLoc')) $('artCopyLoc').onclick = () => copyText(locateCmd, '/locate 명령어 복사 완료');
    body.querySelectorAll('[data-open]').forEach((btn) => {
      btn.onclick = () => {
        const [k, targetId] = btn.dataset.open.split('|');
        openArticle(k, targetId);
      };
    });
  }

  $('articleBg').classList.add('open');
  $('articleModal').scrollTop = 0;
  document.body.style.overflow = 'hidden';
}

function closeArticle(updateHash = true) {
  $('articleBg').classList.remove('open');
  document.body.style.overflow = '';
  STATE.currentArticle = null;
  if (updateHash) history.replaceState(null, '', `#${STATE.route}`);
}

/* ==================== Global Omni-Search ==================== */
function runGlobalSearch(raw) {
  const kw = raw.trim().toLowerCase();
  const dd = $('gsDropdown');
  $('gsClear').classList.toggle('show', kw.length > 0);
  if (!kw) {
    dd.classList.remove('open');
    return;
  }
  const tokens = kw.split(/\s+/);
  const match = (s) => tokens.every((t) => s.includes(t));

  const groups = [
    {
      label: '보스',
      kind: 'boss',
      hits: DB.bosses
        .filter((b) => match(`${b.ko} ${b.en} ${b.id} ${b.dim} ${b.structure} ${b.summon_text} ${b.drops.map((d) => d.item).join(' ')}`.toLowerCase()))
        .slice(0, 6),
    },
    {
      label: '무기',
      kind: 'weapon',
      hits: DB.weapons.filter((w) => match(`${w.ko} ${w.en} ${w.id} ${w.summary} ${w.school}`.toLowerCase())).slice(0, 6),
    },
    {
      label: '방어구',
      kind: 'armor',
      hits: DB.armors.filter((a) => match(`${a.ko} ${a.en} ${a.id} ${a.stat_summary} ${a.summary}`.toLowerCase())).slice(0, 6),
    },
    {
      label: '장신구',
      kind: 'trinket',
      hits: DB.trinkets.filter((t) => match(`${t.ko} ${t.en} ${t.id} ${t.slot_label} ${t.stats} ${t.summary} ${t.mod}`.toLowerCase())).slice(0, 6),
    },
    {
      label: '인챈트',
      kind: 'enchant',
      hits: DB.enchants.filter((e) => match(`${e.ko} ${e.en} ${e.id} ${e.desc} ${e.slot || e.target || ''} ${e.compat_group || ''}`.toLowerCase())).slice(0, 7),
    },
    {
      label: '주문서',
      kind: 'spellbook',
      hits: DB.spellbooks
        .filter((b) => match(`${b.ko} ${b.en} ${b.role} ${b.spells.map((s) => s.name).join(' ')}`.toLowerCase()))
        .slice(0, 5),
    },
    {
      label: '엔드의 눈',
      kind: 'eye',
      hits: DB.eyes.filter((ey) => match(`${ey.ko} ${ey.en} ${ey.structure} ${ey.note}`.toLowerCase())).slice(0, 4),
    },
  ].filter((g) => g.hits.length > 0);

  if (!groups.length) {
    dd.innerHTML = `<div class="gs-empty">"${esc(raw)}"에 해당하는 위키 항목이 없습니다.</div>`;
    dd.classList.add('open');
    return;
  }

  dd.innerHTML = groups
    .map(
      (g) => `
      <div class="gs-grp">${g.label} (${g.hits.length})</div>
      ${g.hits
        .map(
          (item) => `
        <button class="gs-item" data-gs="${g.kind}|${esc(item.id)}">
          ${iconHtml(item.icon_id || item.id, g.label[0], 'sm')}
          <div style="min-width:0;flex:1">
            <div class="gs-item-title">${esc(item.ko)} <span style="font-weight:400;color:var(--muted);font-size:0.76rem">${esc(item.en || '')}</span></div>
            <div class="gs-item-sub">${esc(item.summary || item.desc || item.note || item.summon_text || '')}</div>
          </div>
        </button>`
        )
        .join('')}`
    )
    .join('');

  dd.querySelectorAll('[data-gs]').forEach((btn) => {
    btn.onclick = () => {
      const [k, id] = btn.dataset.gs.split('|');
      dd.classList.remove('open');
      openArticle(k, id);
    };
  });
  dd.classList.add('open');
}

/* ==================== Theme & Mobile Sheet & Init ==================== */
function initTheme() {
  const saved = localStorage.getItem('jpw_theme') || 'dark';
  applyTheme(saved);
  $('themeBtn').onclick = () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    applyTheme(next);
  };
}
function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  localStorage.setItem('jpw_theme', theme);
  $('themeBtn').textContent = theme === 'dark' ? '☀' : '☾';
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = theme === 'dark' ? '#0d1117' : '#ffffff';
}

function openMoreSheet() { $('moreSheetBg').classList.add('open'); }
function closeMoreSheet() { $('moreSheetBg').classList.remove('open'); }

async function boot() {
  initTheme();

  // Wire static UI controls
  $('brandHome').onclick = () => navigate('home');
  $('mobHomeBtn').onclick = () => navigate('home');
  $('mobBmBtn').onclick = () => navigate('bookmarks');
  document.querySelectorAll('#sideNav .side-link').forEach((b) => (b.onclick = () => navigate(b.dataset.route)));
  document.querySelectorAll('#bottomNav .bnav-btn').forEach((b) => {
    b.onclick = () => (b.dataset.route === 'more' ? openMoreSheet() : navigate(b.dataset.route));
  });
  $('moreSheetClose').onclick = closeMoreSheet;
  $('moreSheetBg').onclick = (e) => { if (e.target === $('moreSheetBg')) closeMoreSheet(); };
  document.querySelectorAll('.sheet-item').forEach((b) => (b.onclick = () => navigate(b.dataset.route)));

  $('articleBack').onclick = () => closeArticle(true);
  $('articleBg').onclick = (e) => { if (e.target === $('articleBg')) closeArticle(true); };
  $('articleBm').onclick = () => {
    if (!STATE.currentArticle) return;
    const key = `${STATE.currentArticle.kind}|${STATE.currentArticle.id}`;
    if (STATE.bookmarks.has(key)) {
      STATE.bookmarks.delete(key);
      showToast('북마크에서 제거되었습니다.');
    } else {
      STATE.bookmarks.add(key);
      showToast('북마크에 저장되었습니다.');
    }
    saveBookmarks();
    const isBm = STATE.bookmarks.has(key);
    $('articleBm').textContent = isBm ? '★ 저장됨' : '☆ 저장';
    $('articleBm').classList.toggle('saved', isBm);
    if (STATE.route === 'bookmarks') renderBookmarks($('content'));
  };
  $('articleShare').onclick = () => copyText(location.href, '위키 문서 링크가 복사되었습니다.');

  const gs = $('globalSearch');
  gs.addEventListener('input', (e) => runGlobalSearch(e.target.value));
  gs.addEventListener('focus', () => { if (gs.value.trim()) runGlobalSearch(gs.value); });
  $('gsClear').onclick = () => { gs.value = ''; $('gsClear').classList.remove('show'); $('gsDropdown').classList.remove('open'); };
  document.addEventListener('click', (e) => { if (!$('globalSearchWrap').contains(e.target)) $('gsDropdown').classList.remove('open'); });
  document.addEventListener('keydown', (e) => {
    if (e.key === '/' && document.activeElement.tagName !== 'INPUT' && document.activeElement.tagName !== 'TEXTAREA') {
      e.preventDefault();
      gs.focus();
    } else if (e.key === 'Escape') {
      $('gsDropdown').classList.remove('open');
      if ($('articleBg').classList.contains('open')) closeArticle(true);
      closeMoreSheet();
    }
  });
  window.addEventListener('hashchange', handleHash);

  // Load all JSON datasets in parallel
  try {
    const [weapons, armors, trinkets, spellbooks, enchants, eyes, builds, bosses, systems, latecomer, icons] = await Promise.all([
      fetch('./data/weapons.json').then((r) => r.json()),
      fetch('./data/armors.json').then((r) => r.json()),
      fetch('./data/trinkets.json').then((r) => r.json()),
      fetch('./data/spellbooks.json').then((r) => r.json()),
      fetch('./data/enchants.json').then((r) => r.json()),
      fetch('./data/eyes.json').then((r) => r.json()),
      fetch('./data/builds.json').then((r) => r.json()),
      fetch('./data/bosses.json').then((r) => r.json()),
      fetch('./data/systems.json').then((r) => r.json()),
      fetch('./data/latecomer.json').then((r) => r.json()),
      fetch('./data/icons.json').then((r) => r.json()),
    ]);
    DB.weapons = weapons;
    DB.armors = armors;
    DB.trinkets = trinkets;
    DB.spellbooks = spellbooks;
    DB.enchants = enchants;
    DB.eyes = eyes;
    DB.builds = builds;
    DB.bosses = bosses;
    DB.systems = systems;
    DB.latecomer = latecomer;
    DB.icons = icons;

    weapons.forEach((x) => DB.byId.weapon.set(x.id, x));
    armors.forEach((x) => DB.byId.armor.set(x.id, x));
    trinkets.forEach((x) => DB.byId.trinket.set(x.id, x));
    spellbooks.forEach((x) => DB.byId.spellbook.set(x.id, x));
    enchants.forEach((x) => DB.byId.enchant.set(x.id, x));
    eyes.forEach((x) => DB.byId.eye.set(x.id, x));
    bosses.forEach((x) => DB.byId.boss.set(x.id, x));

    $('cntWeapons').textContent = weapons.length;
    $('cntArmors').textContent = armors.length;
    if ($('cntTrinkets')) $('cntTrinkets').textContent = trinkets.length;
    $('cntBooks').textContent = spellbooks.length;
    $('cntEnchants').textContent = enchants.length;
    $('cntBosses').textContent = bosses.length;
    $('cntBuilds').textContent = builds.length;
    saveBookmarks();
    saveEyes();
    saveLatecomer();

    handleHash();

    // Register Service Worker for PWA offline caching
    if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
  } catch (err) {
    $('content').innerHTML = `<div class="notice-box warn">데이터를 불러오지 못했습니다. (${esc(err.message)})</div>`;
  }
}

boot();
