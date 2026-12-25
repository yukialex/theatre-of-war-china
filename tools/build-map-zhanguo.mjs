// Builds src/scenarios/zhanguo/map.json: the 戰國 map in 334 BC (the year of 徐州相王), with 郡-sized spaces
// and the 九州 as regions. The spaces are this game's own design, grown from a point near each seat (see
// tools/mapkit.mjs); seats and borders are approximate, a game board and not a historical atlas.
//
// Usage: node tools/build-map-zhanguo.mjs <folder with Natural Earth GeoJSON>
//   The folder needs ne_10m_rivers_lake_centerlines.geojson and ne_10m_lakes.geojson
//   from https://github.com/nvkelso/natural-earth-vector (geojson folder).
import { buildMap } from './mapkit.mjs';
const neDir = process.argv[2];
if (!neDir) { console.error('usage: node tools/build-map-zhanguo.mjs <Natural Earth GeoJSON folder>'); process.exit(1); }

// ---------- the 九州 (of the 禹貢 and the 職方, simplified) ----------
// [id, 中文, English, production bonus for holding all of it]
const REGIONS = [
  ['yongzhou', '雍州', 'Yongzhou', 2], ['bashu', '梁州', 'Liangzhou (Ba–Shu)', 2], ['jizhou', '冀州', 'Jizhou', 2], ['bingzhou', '并州', 'Bingzhou', 1],
  ['youzhou', '幽州', 'Youzhou', 2], ['qingzhou', '青州', 'Qingzhou', 2], ['yanzhou', '兗州', 'Yanzhou', 1], ['xuzhou', '徐州', 'Xuzhou', 1],
  ['yuzhou', '豫州', 'Yuzhou', 3], ['jingzhou', '荊州', 'Jingzhou', 1], ['yangzhou', '揚州', 'Yangzhou', 2],
];

// ---------- the spaces ----------
// [id, 中文, English, region, lon, lat, terrain, production, holder in 334 BC, growth radius km (default 260)]
// Holders: qin 秦, liang 魏 (the state was also called 梁 after it moved to 大梁), han 韓, zhao 趙, qi 齊, chu 楚,
// yan 燕; minor powers zhou 周, song 宋, lu 魯, wey 衛, zhongshan 中山, shuguo 蜀, baguo 巴, yue 越, yiqu 義渠;
// null: no one (the steppe and the north-east, not yet taken from the 胡).
const J = [
  // 雍州
  ['neishi', '內史', 'Neishi', 'yongzhou', 108.8, 34.4, 'plain', 4, 'qin'],
  ['yongcheng', '雍', 'Yong', 'yongzhou', 107.4, 34.5, 'plain', 2, 'qin'],
  ['longxi', '隴西', 'Longxi', 'yongzhou', 104.9, 35.0, 'hills', 1, 'qin', 230],
  ['beidi', '北地', 'Beidi', 'yongzhou', 107.4, 35.9, 'hills', 1, 'yiqu'],
  ['shangjun', '上郡', 'Shang', 'yongzhou', 109.7, 37.3, 'hills', 1, 'liang'],
  ['hexi', '河西', 'Hexi', 'yongzhou', 110.0, 35.3, 'plain', 1, 'liang'],
  ['shang', '商', 'Shang (Shangyu)', 'yongzhou', 110.2, 33.9, 'mountains', 1, 'qin'],
  // 梁州
  ['hanzhong', '漢中', 'Hanzhong', 'bashu', 107.0, 33.1, 'hills', 1, 'chu'],
  ['shu', '蜀', 'Shu', 'bashu', 103.9, 30.7, 'plain', 3, 'shuguo'],
  ['qiong', '邛', 'Qiong', 'bashu', 102.9, 29.6, 'mountains', 0, 'shuguo', 200],
  ['ba', '巴', 'Ba', 'bashu', 106.5, 29.6, 'hills', 2, 'baguo'],
  ['langzhong', '閬中', 'Langzhong', 'bashu', 106.0, 31.6, 'hills', 1, 'baguo'],
  // 冀州
  ['hedong', '河東', 'Hedong', 'jizhou', 111.1, 35.3, 'hills', 2, 'liang'],
  ['pingyang', '平陽', 'Pingyang', 'jizhou', 111.5, 36.1, 'hills', 2, 'han'],
  ['shangdang', '上黨', 'Shangdang', 'jizhou', 113.0, 36.3, 'mountains', 2, 'han'],
  ['henei', '河內', 'Henei', 'jizhou', 113.6, 35.3, 'plain', 2, 'liang'],
  ['handan', '邯鄲', 'Handan', 'jizhou', 114.5, 36.6, 'plain', 3, 'zhao'],
  ['julu', '鉅鹿', 'Julu', 'jizhou', 115.2, 37.4, 'plain', 1, 'zhao'],
  ['wey', '衛', 'Wey', 'jizhou', 115.0, 35.7, 'plain', 1, 'wey'],
  ['zhongshan', '中山', 'Zhongshan', 'jizhou', 114.5, 38.3, 'plain', 2, 'zhongshan'],
  ['hejian', '河間', 'Hejian', 'jizhou', 116.2, 38.4, 'plain', 1, 'yan'],
  // 并州
  ['jinyang', '晉陽', 'Jinyang', 'bingzhou', 112.5, 37.7, 'hills', 2, 'zhao'],
  ['xihe', '西河', 'Xihe', 'bingzhou', 111.0, 37.5, 'hills', 1, 'zhao'],
  ['dai', '代', 'Dai', 'bingzhou', 114.5, 39.8, 'hills', 1, 'zhao'],
  ['yanmen', '雁門', 'Yanmen', 'bingzhou', 112.7, 39.3, 'hills', 0, null],
  ['yunzhong', '雲中', 'Yunzhong', 'bingzhou', 111.3, 40.6, 'plain', 0, null, 230],
  // 幽州
  ['ji', '薊', 'Ji', 'youzhou', 116.5, 39.9, 'plain', 3, 'yan'],
  ['wuyang', '武陽', 'Wuyang', 'youzhou', 115.5, 39.3, 'plain', 2, 'yan'],
  ['shanggu', '上谷', 'Shanggu', 'youzhou', 115.5, 40.6, 'hills', 1, 'yan'],
  ['yuyang', '漁陽', 'Yuyang', 'youzhou', 117.2, 40.6, 'hills', 1, 'yan'],
  ['youbeiping', '右北平', 'Youbeiping', 'youzhou', 118.7, 40.4, 'hills', 1, null],
  ['liaoxi', '遼西', 'Liaoxi', 'youzhou', 120.4, 41.0, 'hills', 1, null],
  ['liaodong', '遼東', 'Liaodong', 'youzhou', 122.9, 41.0, 'hills', 1, null, 270],
  // 青州
  ['linzi', '臨淄', 'Linzi', 'qingzhou', 118.3, 36.85, 'plain', 3, 'qi'],
  ['jimo', '即墨', 'Jimo', 'qingzhou', 120.3, 36.5, 'hills', 1, 'qi'],
  ['gaotang', '高唐', 'Gaotang', 'qingzhou', 116.3, 36.9, 'plain', 1, 'qi'],
  ['jibei', '濟北', 'Jibei', 'qingzhou', 117.2, 36.2, 'hills', 1, 'qi'],
  ['ju', '莒', 'Ju', 'qingzhou', 118.9, 35.6, 'hills', 1, 'qi'],
  // 兗州
  ['donga', '阿', 'E', 'yanzhou', 116.0, 36.05, 'plain', 1, 'qi'],
  ['lu', '魯', 'Lu', 'yanzhou', 117.0, 35.5, 'hills', 1, 'lu'],
  // 徐州
  ['pengcheng', '彭城', 'Pengcheng', 'xuzhou', 117.2, 34.3, 'plain', 1, 'song'],
  ['xue', '薛', 'Xue', 'xuzhou', 117.6, 34.95, 'hills', 1, 'qi'],
  ['xiapi', '下邳', 'Xiapi', 'xuzhou', 118.1, 33.6, 'plain', 1, 'chu'],
  ['guangling', '廣陵', 'Guangling', 'xuzhou', 119.4, 32.7, 'marsh', 0, 'chu'],
  // 豫州
  ['daliang', '大梁', 'Daliang', 'yuzhou', 114.35, 34.8, 'plain', 3, 'liang'],
  ['xinzheng', '新鄭', 'Xinzheng', 'yuzhou', 113.7, 34.4, 'plain', 3, 'han'],
  ['xingyang', '滎陽', 'Xingyang', 'yuzhou', 113.35, 34.85, 'plain', 1, 'han', 70],
  ['yangzhai', '陽翟', 'Yangzhai', 'yuzhou', 113.4, 34.1, 'plain', 1, 'han', 80],
  ['yiyang', '宜陽', 'Yiyang', 'yuzhou', 112.0, 34.5, 'hills', 1, 'han', 80],
  ['luoyi', '雒邑', 'Luoyi', 'yuzhou', 112.7, 34.75, 'plain', 2, 'zhou', 70],
  ['shan', '陝', 'Shan', 'yuzhou', 111.3, 34.65, 'hills', 1, 'liang'],
  ['song', '宋', 'Song', 'yuzhou', 115.8, 34.35, 'plain', 2, 'song'],
  ['chen', '陳', 'Chen', 'yuzhou', 114.9, 33.7, 'plain', 2, 'chu'],
  ['shangcai', '上蔡', 'Shangcai', 'yuzhou', 114.2, 33.2, 'plain', 1, 'chu'],
  ['fangcheng', '方城', 'Fangcheng', 'yuzhou', 113.3, 33.4, 'hills', 1, 'chu'],
  // 荊州
  ['wan', '宛', 'Wan', 'jingzhou', 112.5, 33.0, 'plain', 2, 'chu'],
  ['yancheng', '鄢', 'Yan (Yancheng)', 'jingzhou', 112.2, 31.7, 'plain', 1, 'chu'],
  ['ying', '郢', 'Ying', 'jingzhou', 112.2, 30.4, 'plain', 3, 'chu'],
  ['shangyong', '上庸', 'Shangyong', 'jingzhou', 110.1, 32.3, 'mountains', 0, 'chu'],
  ['jiangxia', '夏', 'Xia', 'jingzhou', 114.2, 30.6, 'marsh', 1, 'chu'],
  ['changsha', '長沙', 'Changsha', 'jingzhou', 113.0, 28.0, 'hills', 0, 'chu'],
  ['qianzhong', '黔中', 'Qianzhong', 'jingzhou', 109.9, 28.4, 'mountains', 0, 'chu'],
  // 揚州
  ['shouchun', '壽春', 'Shouchun', 'yangzhou', 116.8, 32.6, 'plain', 2, 'chu'],
  ['chao', '巢', 'Chao', 'yangzhou', 117.6, 31.6, 'plain', 0, 'chu'],
  ['lujiang', '廬江', 'Lujiang', 'yangzhou', 116.2, 30.9, 'hills', 0, 'chu'],
  ['danyang', '丹陽', 'Danyang', 'yangzhou', 118.8, 31.0, 'hills', 0, 'chu'],
  ['yuzhang', '豫章', 'Yuzhang', 'yangzhou', 115.9, 28.7, 'hills', 0, 'chu'],
  ['wu', '吳', 'Wu', 'yangzhou', 120.5, 31.3, 'marsh', 2, 'yue'],
  ['kuaiji', '會稽', 'Kuaiji', 'yangzhou', 120.5, 29.9, 'hills', 2, 'yue'],
];

// Seats of government where troops are raised at the start: the capitals and great cities.
const SEATS = ['neishi', 'daliang', 'hedong', 'xinzheng', 'handan', 'jinyang', 'linzi', 'jimo', 'ying', 'wan', 'chen', 'shouchun', 'ji',
  'wuyang', 'luoyi', 'song', 'zhongshan', 'shu', 'ba', 'wu'];

// Walled cities: [id, 中文, English, space, lon, lat]
const CITIES = [
  ['xianyang', '咸陽', 'Xianyang', 'neishi', 108.71, 34.33], ['daliangcity', '大梁', 'Daliang', 'daliang', 114.35, 34.79],
  ['anyi', '安邑', 'Anyi', 'hedong', 111.1, 35.1], ['xinzhengcity', '新鄭', 'Xinzheng', 'xinzheng', 113.74, 34.4],
  ['handancity', '邯鄲', 'Handan', 'handan', 114.48, 36.6],
  ['jinyangcity', '晉陽', 'Jinyang', 'jinyang', 112.55, 37.75], ['linzicity', '臨淄', 'Linzi', 'linzi', 118.35, 36.85],
  ['jimocity', '即墨', 'Jimo', 'jimo', 120.45, 36.4], ['yingdu', '郢都', 'Ying', 'ying', 112.18, 30.42],
  ['wancity', '宛', 'Wan', 'wan', 112.53, 33.0], ['chencity', '陳', 'Chen', 'chen', 114.88, 33.73],
  ['jicheng', '薊城', 'Ji', 'ji', 116.38, 39.9], ['chengzhou', '成周', 'Chengzhou', 'luoyi', 112.65, 34.72],
  ['lingshou', '靈壽', 'Lingshou', 'zhongshan', 114.38, 38.3],
  // 韓's old capital, and 燕's lower capital 下都
  ['yangzhaicity', '陽翟', 'Yangzhai', 'yangzhai', 113.46, 34.15], ['xiadu', '下都', 'Xiadu', 'wuyang', 115.45, 39.35],
];

// Borders that are passes: [space, space, id, 中文, English, lon, lat]. A pass also makes a link where the grid
// found none, or where a ridge would otherwise close the border.
const PASSES = [
  ['hexi', 'shan', 'hangu', '函谷關', 'Hangu Pass', 110.9, 34.6],
  ['shang', 'wan', 'wuguan', '武關', 'Wu Pass', 110.6, 33.6],
  ['hanzhong', 'yongcheng', 'baoxie', '褒斜道', 'Bao–Xie Road', 107.4, 34.0],
  ['hanzhong', 'shu', 'shiniu', '石牛道', 'Stone Ox Road', 105.6, 32.3],
  ['ba', 'ying', 'hanguan', '扞關', 'Han Pass', 111.0, 30.6],
  ['zhongshan', 'jinyang', 'jingxing', '井陘', 'Jingxing Pass', 113.95, 38.05],
  ['shangdang', 'handan', 'fukou', '滏口陘', 'Fukou Pass', 113.6, 36.5],
  ['shangdang', 'henei', 'taihang', '太行陘', 'Taihang Pass', 112.95, 35.55],
  ['yanmen', 'jinyang', 'gouzhu', '句注', 'Gouzhu Pass', 112.85, 39.05],
  ['shanggu', 'ji', 'juyong', '居庸關', 'Juyong Pass', 116.05, 40.3],
];
const FORDS = [];
const EASY_FORDS = [['luoyi', 'henei']]; // 孟津
const NO_LINK = [];
const EXTRA_LINK = [];

// Mountain ridges that spaces cannot grow across, and that close the border between the spaces on either side
// unless a pass crosses there. [name, line]
const RIDGES = [
  ['秦嶺', [[104.6, 34.25], [105.6, 34.1], [106.8, 34.15], [107.8, 34.0], [108.8, 33.85], [109.8, 33.8], [110.7, 33.85]]],
  ['大巴山', [[105.9, 32.35], [107.0, 32.45], [108.3, 32.05], [109.4, 31.6], [110.4, 31.35]]],
  ['太行山', [[112.6, 35.2], [113.2, 35.6], [113.75, 36.2], [113.8, 36.9], [114.0, 37.6], [114.2, 38.3], [114.6, 39.0]]],
];
// No river is a barrier: 楚 holds both banks of the 長江, which is crossed like any great river.
const BARRIER = null, FORD_RIVER = '長江';
const REACHES = [];
const REACH_LINKS = [];
// [id, 中文, English, seed lon, lat]
const SEAS = [
  ['s_bohai', '渤海', 'Bohai Sea', 120.0, 39.0],
  ['s_yellow', '黃海', 'Yellow Sea', 123.0, 35.0],
  ['s_east', '東海', 'East Sea', 123.0, 29.5],
];
const DRAW_RIVERS = ['Yangtze', 'Huang', 'Yellow', 'Han', 'Huai', 'Wei', 'Fen', 'Xiang', 'Gan', 'Jialing', 'Min', 'Liao',
  'Yuan', 'Luan', 'Yongding', 'Wu', 'Jing', 'Ying', 'Fuchun', 'Zi'];
const BORDER_RIVERS = ['Yangtze', 'Huang', 'Yellow', 'Han', 'Huai', 'Wei'];
const OFF_BOARD = [[119.5, 21.5, 122.5, 25.5], [108.0, 17.5, 111.5, 20.13]];
const VIEW = [101.5, 26.5, 125.0, 43.0];

buildMap(neDir, { ERA: 'zhanguo', REGIONS, J, SEATS, CITIES, PASSES, FORDS, EASY_FORDS, NO_LINK, EXTRA_LINK, RIDGES, BARRIER, FORD_RIVER,
  REACHES, REACH_LINKS, SEAS, DRAW_RIVERS, BORDER_RIVERS, OFF_BOARD, VIEW });
