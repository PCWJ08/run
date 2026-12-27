/**
 * 正午田径场 · 排行榜 Worker
 *
 *   GET  /api/leaderboard?limit=50   读取榜单（默认前 50 名，最多 100 名）
 *   POST /api/leaderboard            提交成绩，请求体 { score: 整数, timeMs: 毫秒 }
 *
 * 存储：KV 单键 `run:leaderboard` 保存 JSON 数组，按分数降序、同分按用时升序，只保留前 100 名。
 * 隐私：玩家 IP 仅在请求内存中用于解析地区与限流，不落盘；落盘的只有解析后的「国家 · 地区」文本。
 * 限流：每个 IP 每分钟最多提交 6 次，计数键保存 IP 的 SHA-256 截断值，TTL 到期自动清除。
 * 说明：分数由客户端上报，服务端只做范围校验与限流，适用于 demo 级别的排行榜，不防范刻意作弊。
 */

const BOARD_KEY = 'run:leaderboard';
const BOARD_LIMIT = 100;
const DEFAULT_TOP = 50;
const RATE_LIMIT = 6;
const RATE_WINDOW_SECONDS = 60;
const MAX_SCORE = 1000000;
const MAX_TIME_MS = 24 * 60 * 60 * 1000;

const CORS_HEADERS = Object.freeze({
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
});

// ISO 3166-1 alpha-2 → 中文简称。未收录的代码原样返回（大写两位码）。
const COUNTRY_ZH = Object.freeze({
  AD: '安道尔', AE: '阿联酋', AF: '阿富汗', AG: '安提瓜和巴布达', AI: '安圭拉', AL: '阿尔巴尼亚', AM: '亚美尼亚', AO: '安哥拉',
  AR: '阿根廷', AS: '美属萨摩亚', AT: '奥地利', AU: '澳大利亚', AW: '阿鲁巴', AZ: '阿塞拜疆', BA: '波黑', BB: '巴巴多斯',
  BD: '孟加拉国', BE: '比利时', BF: '布基纳法索', BG: '保加利亚', BH: '巴林', BI: '布隆迪', BJ: '贝宁', BM: '百慕大',
  BN: '文莱', BO: '玻利维亚', BR: '巴西', BS: '巴哈马', BT: '不丹', BW: '博茨瓦纳', BY: '白俄罗斯', BZ: '伯利兹',
  CA: '加拿大', CD: '刚果（金）', CF: '中非共和国', CG: '刚果（布）', CH: '瑞士', CI: '科特迪瓦', CL: '智利', CM: '喀麦隆',
  CN: '中国', CO: '哥伦比亚', CR: '哥斯达黎加', CU: '古巴', CV: '佛得角', CY: '塞浦路斯', CZ: '捷克', DE: '德国',
  DJ: '吉布提', DK: '丹麦', DM: '多米尼克', DO: '多米尼加', DZ: '阿尔及利亚', EC: '厄瓜多尔', EE: '爱沙尼亚', EG: '埃及',
  ER: '厄立特里亚', ES: '西班牙', ET: '埃塞俄比亚', FI: '芬兰', FJ: '斐济', FR: '法国', GA: '加蓬', GB: '英国',
  GD: '格林纳达', GE: '格鲁吉亚', GH: '加纳', GI: '直布罗陀', GL: '格陵兰', GM: '冈比亚', GN: '几内亚', GQ: '赤道几内亚',
  GR: '希腊', GT: '危地马拉', GU: '关岛', GW: '几内亚比绍', GY: '圭亚那', HK: '中国香港', HN: '洪都拉斯', HR: '克罗地亚',
  HT: '海地', HU: '匈牙利', ID: '印度尼西亚', IE: '爱尔兰', IL: '以色列', IN: '印度', IQ: '伊拉克', IR: '伊朗',
  IS: '冰岛', IT: '意大利', JM: '牙买加', JO: '约旦', JP: '日本', KE: '肯尼亚', KG: '吉尔吉斯斯坦', KH: '柬埔寨',
  KM: '科摩罗', KP: '朝鲜', KR: '韩国', KW: '科威特', KZ: '哈萨克斯坦', LA: '老挝', LB: '黎巴嫩', LC: '圣卢西亚',
  LI: '列支敦士登', LK: '斯里兰卡', LR: '利比里亚', LS: '莱索托', LT: '立陶宛', LU: '卢森堡', LV: '拉脱维亚', LY: '利比亚',
  MA: '摩洛哥', MC: '摩纳哥', MD: '摩尔多瓦', ME: '黑山', MG: '马达加斯加', MK: '北马其顿', ML: '马里', MM: '缅甸',
  MN: '蒙古', MO: '中国澳门', MR: '毛里塔尼亚', MT: '马耳他', MU: '毛里求斯', MV: '马尔代夫', MW: '马拉维', MX: '墨西哥',
  MY: '马来西亚', MZ: '莫桑比克', NA: '纳米比亚', NE: '尼日尔', NG: '尼日利亚', NI: '尼加拉瓜', NL: '荷兰', NO: '挪威',
  NP: '尼泊尔', NZ: '新西兰', OM: '阿曼', PA: '巴拿马', PE: '秘鲁', PG: '巴布亚新几内亚', PH: '菲律宾', PK: '巴基斯坦',
  PL: '波兰', PR: '波多黎各', PS: '巴勒斯坦', PT: '葡萄牙', PY: '巴拉圭', QA: '卡塔尔', RO: '罗马尼亚', RS: '塞尔维亚',
  RU: '俄罗斯', RW: '卢旺达', SA: '沙特阿拉伯', SC: '塞舌尔', SD: '苏丹', SE: '瑞典', SG: '新加坡', SI: '斯洛文尼亚',
  SK: '斯洛伐克', SL: '塞拉利昂', SN: '塞内加尔', SO: '索马里', SR: '苏里南', SS: '南苏丹', SV: '萨尔瓦多', SY: '叙利亚',
  SZ: '斯威士兰', TD: '乍得', TG: '多哥', TH: '泰国', TJ: '塔吉克斯坦', TL: '东帝汶', TM: '土库曼斯坦', TN: '突尼斯',
  TR: '土耳其', TT: '特立尼达和多巴哥', TW: '中国台湾', TZ: '坦桑尼亚', UA: '乌克兰', UG: '乌干达', US: '美国',
  UY: '乌拉圭', UZ: '乌兹别克斯坦', VE: '委内瑞拉', VN: '越南', YE: '也门', ZA: '南非', ZM: '赞比亚', ZW: '津巴布韦',
});

// ISO 3166-2:CN 省级行政区代码 → 中文。Cloudflare 的 regionCode 对中国返回该代码后缀。
const CN_REGION_ZH = Object.freeze({
  BJ: '北京', TJ: '天津', HE: '河北', SX: '山西', NM: '内蒙古', LN: '辽宁', JL: '吉林', HL: '黑龙江', SH: '上海', JS: '江苏',
  ZJ: '浙江', AH: '安徽', FJ: '福建', JX: '江西', SD: '山东', HA: '河南', HB: '湖北', HN: '湖南', GD: '广东', GX: '广西',
  HI: '海南', CQ: '重庆', SC: '四川', GZ: '贵州', YN: '云南', XZ: '西藏', SN: '陕西', GS: '甘肃', QH: '青海', NX: '宁夏', XJ: '新疆',
});

// regionCode 缺失时回退匹配英文省名。
const CN_REGION_EN_ZH = Object.freeze({
  Beijing: '北京', Tianjin: '天津', Hebei: '河北', Shanxi: '山西', 'Nei Mongol': '内蒙古', Liaoning: '辽宁', Jilin: '吉林',
  'Heilongjiang': '黑龙江', Shanghai: '上海', Jiangsu: '江苏', Zhejiang: '浙江', Anhui: '安徽', Fujian: '福建', Jiangxi: '江西',
  Shandong: '山东', Henan: '河南', Hubei: '湖北', Hunan: '湖南', Guangdong: '广东', 'Guangxi': '广西', Hainan: '海南',
  Chongqing: '重庆', Sichuan: '四川', Guizhou: '贵州', Yunnan: '云南', Xizang: '西藏', Shaanxi: '陕西', Gansu: '甘肃',
  Qinghai: '青海', Ningxia: '宁夏', 'Xinjiang': '新疆',
});

// 常见城市英文名 → 中文，覆盖不到的城市保留英文原名。
const CITY_ZH = Object.freeze({
  Beijing: '北京', Shanghai: '上海', Guangzhou: '广州', Shenzhen: '深圳', Hangzhou: '杭州', Nanjing: '南京', Chengdu: '成都',
  Chongqing: '重庆', Wuhan: '武汉', "Xi'an": '西安', Xian: '西安', Tianjin: '天津', Suzhou: '苏州', Zhengzhou: '郑州',
  Changsha: '长沙', Shenyang: '沈阳', Qingdao: '青岛', Jinan: '济南', Dalian: '大连', Xiamen: '厦门', Fuzhou: '福州',
  Hefei: '合肥', Kunming: '昆明', Harbin: '哈尔滨', Changchun: '长春', Shijiazhuang: '石家庄', Taiyuan: '太原', Nanchang: '南昌',
  Guiyang: '贵阳', Nanning: '南宁', Lanzhou: '兰州', Urumqi: '乌鲁木齐', Hohhot: '呼和浩特', Lhasa: '拉萨', Yinchuan: '银川',
  Xining: '西宁', Haikou: '海口', Sanya: '三亚', Wenzhou: '温州', Ningbo: '宁波', Wuxi: '无锡', Dongguan: '东莞', Foshan: '佛山',
  Zhuhai: '珠海', Zhongshan: '中山', Huizhou: '惠州', Quanzhou: '泉州', Jiaxing: '嘉兴', Jinhua: '金华', Shaoxing: '绍兴',
  Nantong: '南通', Xuzhou: '徐州', Changzhou: '常州', Tangshan: '唐山', Luoyang: '洛阳', Guilin: '桂林', Zhangjiajie: '张家界',
  'Hong Kong': '香港', Kowloon: '九龙', Macau: '澳门', Taipei: '台北', Taichung: '台中', Kaohsiung: '高雄', 'New Taipei': '新北',
  Tokyo: '东京', Osaka: '大阪', Kyoto: '京都', Seoul: '首尔', Singapore: '新加坡', 'New York': '纽约', 'Los Angeles': '洛杉矶',
  'San Francisco': '旧金山', Seattle: '西雅图', Chicago: '芝加哥', Boston: '波士顿', Washington: '华盛顿', London: '伦敦',
  Paris: '巴黎', Berlin: '柏林', Frankfurt: '法兰克福', Amsterdam: '阿姆斯特丹', Sydney: '悉尼', Melbourne: '墨尔本',
  Toronto: '多伦多', Vancouver: '温哥华', Moscow: '莫斯科', Dubai: '迪拜', Mumbai: '孟买', 'New Delhi': '新德里', Bangkok: '曼谷',
});

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...CORS_HEADERS },
  });
}

// 客户端 IP：Cloudflare 边缘注入的头最可靠，其次取 X-Forwarded-For 的首段（本地 / 代理环境）。
function clientIp(request) {
  const forwarded = request.headers.get('x-forwarded-for');
  return request.headers.get('cf-connecting-ip') || (forwarded ? forwarded.split(',')[0].trim() : '') || '0.0.0.0';
}

async function sha256(text) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function randomId() {
  return [...crypto.getRandomValues(new Uint8Array(6))].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

// 把 Cloudflare 的地理信息拼成「国家 · 省份 · 城市」；中国与港澳台翻译到中文，其他国家翻译国名并保留英文城市。
function resolveRegion(cf) {
  if (!cf || !cf.country) return '未知地区';
  const country = String(cf.country).toUpperCase();
  const countryName = COUNTRY_ZH[country] || country;
  const city = cf.city ? String(cf.city) : '';
  const region = cf.region ? String(cf.region) : '';
  const cityZh = CITY_ZH[city] || city;
  if (country === 'CN') {
    const province = CN_REGION_ZH[String(cf.regionCode || '').toUpperCase()] || CN_REGION_EN_ZH[region] || '';
    return ['中国', province, cityZh].filter(Boolean).join(' · ');
  }
  return [countryName, cityZh || region].filter(Boolean).join(' · ');
}

function sortBoard(board) {
  // 分数高者在前；同分时用时短者在前（躲避得分占比更高）；再按提交时间先后
  return board.sort((a, b) => b.score - a.score || a.timeMs - b.timeMs || a.ts - b.ts);
}

async function readBoard(env) {
  const raw = await env.LEADERBOARD.get(BOARD_KEY, 'json');
  return Array.isArray(raw) ? raw : [];
}

async function getLeaderboard(url, env) {
  const requested = Number(url.searchParams.get('limit'));
  const limit = Math.min(BOARD_LIMIT, Math.max(1, Number.isInteger(requested) && requested > 0 ? requested : DEFAULT_TOP));
  const board = await readBoard(env);
  const entries = board.slice(0, limit).map((entry, index) => ({
    rank: index + 1, id: entry.id, score: entry.score, timeMs: entry.timeMs, region: entry.region, ts: entry.ts,
  }));
  return json({ ok: true, entries });
}

// 滑动窗口限流：每次命中都把计数键的 TTL 重置为窗口长度，超过阈值即拒绝。
async function isRateLimited(env, ip) {
  const key = 'rate:' + (await sha256(ip)).slice(0, 16);
  const count = Number(await env.LEADERBOARD.get(key)) || 0;
  if (count >= RATE_LIMIT) return true;
  await env.LEADERBOARD.put(key, String(count + 1), { expirationTtl: RATE_WINDOW_SECONDS });
  return false;
}

async function submitScore(request, env) {
  let payload;
  try {
    payload = await request.json();
  } catch (error) {
    return json({ ok: false, error: '请求体必须是 JSON' }, 400);
  }
  const score = Number(payload && payload.score);
  const timeMs = Number(payload && payload.timeMs);
  if (!Number.isInteger(score) || score < 0 || score > MAX_SCORE) return json({ ok: false, error: '分数无效' }, 400);
  if (!Number.isFinite(timeMs) || timeMs < 0 || timeMs > MAX_TIME_MS) return json({ ok: false, error: '用时无效' }, 400);

  if (await isRateLimited(env, clientIp(request))) return json({ ok: false, error: '提交过于频繁，请稍后再试' }, 429);

  const entry = { id: randomId(), score, timeMs: Math.round(timeMs), region: resolveRegion(request.cf), ts: Date.now() };
  const board = sortBoard([...(await readBoard(env)), entry]).slice(0, BOARD_LIMIT);
  await env.LEADERBOARD.put(BOARD_KEY, JSON.stringify(board));
  const rank = board.indexOf(entry) + 1;
  return json({ ok: true, id: entry.id, rank: rank || null, total: board.length });
}

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname !== '/api/leaderboard') return new Response('Not Found', { status: 404, headers: CORS_HEADERS });
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS_HEADERS });
    if (request.method === 'GET') return getLeaderboard(new URL(request.url), env);
    if (request.method === 'POST') return submitScore(request, env);
    return new Response('Method Not Allowed', { status: 405, headers: { ...CORS_HEADERS, Allow: 'GET, POST, OPTIONS' } });
  },
};
