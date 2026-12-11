// Builds src/scenarios/sanguo/map.json: the 三國 map of China in 209, with 郡 as spaces and 州 as regions.
//
// Geography (coastline, rivers, lakes) is Natural Earth, public domain. The 郡 and 州 divisions are this
// game's own design: each 郡 is grown from a point near its historical seat over a 0.05° grid, as far as a
// set radius, and the growth cannot cross the 長江 below 夷陵 or the main mountain ridges, so borders follow
// them. Seats and borders are approximate; the map is a game board, not a historical atlas.
//
// Usage: node tools/build-map-sanguo.mjs <folder with Natural Earth GeoJSON>
//   The folder needs ne_10m_rivers_lake_centerlines.geojson and ne_10m_lakes.geojson
//   from https://github.com/nvkelso/natural-earth-vector (geojson folder).
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import * as turf from '@turf/turf';
import * as d3 from 'd3-geo';
import { contours } from 'd3-contour';
import * as topo from 'topojson-client';
const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const neDir = process.argv[2];
if (!neDir) { console.error('usage: node tools/build-map-sanguo.mjs <Natural Earth GeoJSON folder>'); process.exit(1); }
const readGeo = f => JSON.parse(readFileSync(path.join(neDir, f), 'utf8'));
const landTopo = require('world-atlas/land-50m.json');

// ---------- the 州 ----------
// [id, 中文, English, production bonus for holding all of it]
const REGIONS = [
  ['sili', '司隸', 'Sili', 2], ['yongzhou', '雍州', 'Yong', 1], ['liangzhou', '涼州', 'Liang', 1],
  ['yuzhou', '豫州', 'Yu', 2], ['yanzhou', '兗州', 'Yan', 2], ['xuzhou', '徐州', 'Xu', 1], ['qingzhou', '青州', 'Qing', 1],
  ['jizhou', '冀州', 'Ji', 2], ['youzhou', '幽州', 'You', 1], ['bingzhou', '并州', 'Bing', 1],
  ['yizhou', '益州', 'Yi', 3], ['jingzhou', '荊州', 'Jing', 3], ['yangzhou', '揚州', 'Yang', 3], ['jiaozhou', '交州', 'Jiao', 1],
];

// ---------- the 郡 ----------
// [id, 中文, English, 州, lon, lat, terrain, production, holder in 209, growth radius km (default 260)]
// lon/lat: a point near the seat, moved where needed so neighbouring 郡 get a fair share of the board.
// Holders: wei 曹操, shu 劉備, wu 孫權; minor powers liuzhang 劉璋, zhanglu 張魯, xiliang 馬超·韓遂,
// gongsun 公孫康, shixie 士燮; null: no one (frontier).
const J = [
  // 司隸
  ['henan', '河南', 'Henan', 'sili', 112.6, 34.65, 'plain', 2, 'wei'],
  ['henei', '河內', 'Henei', 'sili', 113.3, 35.25, 'plain', 1, 'wei'],
  ['hedong', '河東', 'Hedong', 'sili', 111.3, 35.45, 'hills', 1, 'wei'],
  ['hongnong', '弘農', 'Hongnong', 'sili', 111.0, 34.25, 'hills', 1, 'wei'],
  // 雍州
  ['jingzhao', '京兆', 'Jingzhao', 'yongzhou', 109.1, 34.15, 'plain', 2, 'wei'],
  ['pingyi', '馮翊', 'Pingyi', 'yongzhou', 109.8, 35.0, 'plain', 1, 'wei'],
  ['fufeng', '扶風', 'Fufeng', 'yongzhou', 107.8, 34.45, 'plain', 1, 'wei'],
  ['beidi', '北地', 'Beidi', 'yongzhou', 108.3, 36.2, 'hills', 1, 'xiliang'],
  ['anding', '安定', 'Anding', 'yongzhou', 106.6, 35.6, 'hills', 1, 'xiliang'],
  ['hanyang', '漢陽', 'Hanyang', 'yongzhou', 105.5, 34.8, 'hills', 1, 'xiliang'],
  // 涼州
  ['longxi', '隴西', 'Longxi', 'liangzhou', 104.1, 35.2, 'hills', 1, 'xiliang'],
  ['wudu', '武都', 'Wudu', 'liangzhou', 105.3, 33.6, 'mountains', 1, 'xiliang'],
  ['jincheng', '金城', 'Jincheng', 'liangzhou', 103.4, 36.25, 'hills', 1, 'xiliang'],
  ['xiping', '西平', 'Xiping', 'liangzhou', 101.7, 36.6, 'mountains', 1, 'xiliang', 200],
  ['wuwei', '武威', 'Wuwei', 'liangzhou', 102.6, 37.9, 'plain', 1, 'xiliang', 230],
  ['zhangye', '張掖', 'Zhangye', 'liangzhou', 100.4, 38.9, 'plain', 1, 'xiliang', 210],
  ['jiuquan', '酒泉', 'Jiuquan', 'liangzhou', 98.5, 39.7, 'plain', 1, 'xiliang', 230],
  // 豫州
  ['yingchuan', '潁川', 'Yingchuan', 'yuzhou', 113.55, 34.1, 'plain', 2, 'wei'],
  ['runan', '汝南', 'Runan', 'yuzhou', 114.6, 33.0, 'plain', 2, 'wei'],
  ['liang', '梁國', 'Liang', 'yuzhou', 115.7, 34.45, 'plain', 1, 'wei'],
  ['pei', '沛國', 'Pei', 'yuzhou', 116.6, 33.75, 'plain', 1, 'wei'],
  ['chen', '陳國', 'Chen', 'yuzhou', 115.0, 33.75, 'plain', 1, 'wei'],
  ['lu', '魯國', 'Lu', 'yuzhou', 117.1, 35.45, 'hills', 1, 'wei'],
  // 兗州
  ['chenliu', '陳留', 'Chenliu', 'yanzhou', 114.6, 34.75, 'plain', 1, 'wei'],
  ['dongjun', '東郡', 'Dong', 'yanzhou', 115.3, 35.85, 'plain', 1, 'wei'],
  ['dongping', '東平', 'Dongping', 'yanzhou', 116.35, 35.95, 'plain', 1, 'wei'],
  ['taishan', '泰山', 'Taishan', 'yanzhou', 117.3, 36.25, 'hills', 1, 'wei'],
  ['shanyang', '山陽', 'Shanyang', 'yanzhou', 116.15, 35.1, 'plain', 1, 'wei'],
  ['jiyin', '濟陰', 'Jiyin', 'yanzhou', 115.35, 35.15, 'plain', 1, 'wei'],
  // 徐州
  ['donghai', '東海', 'Donghai', 'xuzhou', 118.4, 34.6, 'plain', 1, 'wei'],
  ['langya', '琅邪', 'Langya', 'xuzhou', 119.0, 35.75, 'hills', 1, 'wei'],
  ['pengcheng', '彭城', 'Pengcheng', 'xuzhou', 117.35, 34.3, 'plain', 1, 'wei'],
  ['xiapi', '下邳', 'Xiapi', 'xuzhou', 118.2, 33.6, 'plain', 1, 'wei'],
  ['guangling', '廣陵', 'Guangling', 'xuzhou', 119.6, 33.0, 'marsh', 1, 'wei'],
  // 青州
  ['jinan', '濟南', 'Jinan', 'qingzhou', 117.4, 36.75, 'plain', 1, 'wei'],
  ['pingyuan', '平原', 'Pingyuan', 'qingzhou', 116.5, 37.3, 'plain', 1, 'wei'],
  ['qi', '齊國', 'Qi', 'qingzhou', 118.3, 36.9, 'plain', 1, 'wei'],
  ['beihai', '北海', 'Beihai', 'qingzhou', 119.2, 36.45, 'plain', 1, 'wei'],
  ['donglai', '東萊', 'Donglai', 'qingzhou', 120.7, 37.2, 'hills', 0, 'wei'],
  // 冀州
  ['weijun', '魏郡', 'Wei Commandery', 'jizhou', 114.6, 36.3, 'plain', 2, 'wei'],
  ['julu', '鉅鹿', 'Julu', 'jizhou', 114.85, 37.35, 'plain', 1, 'wei'],
  ['changshan', '常山', 'Changshan', 'jizhou', 114.4, 38.1, 'plain', 1, 'wei'],
  ['zhongshan', '中山', 'Zhongshan', 'jizhou', 115.0, 38.75, 'plain', 1, 'wei'],
  ['anping', '安平', 'Anping', 'jizhou', 115.75, 37.85, 'plain', 1, 'wei'],
  ['hejian', '河間', 'Hejian', 'jizhou', 116.2, 38.5, 'plain', 1, 'wei'],
  ['qinghe', '清河', 'Qinghe', 'jizhou', 115.75, 36.95, 'plain', 1, 'wei'],
  ['bohai', '渤海', 'Bohai', 'jizhou', 117.0, 37.95, 'plain', 1, 'wei'],
  // 幽州
  ['zhuo', '涿郡', 'Zhuo', 'youzhou', 115.8, 39.4, 'plain', 1, 'wei'],
  ['guangyang', '廣陽', 'Guangyang', 'youzhou', 116.6, 39.85, 'plain', 1, 'wei'],
  ['dai', '代郡', 'Dai', 'youzhou', 114.3, 39.9, 'hills', 0, 'wei'],
  ['shanggu', '上谷', 'Shanggu', 'youzhou', 115.4, 40.6, 'hills', 0, 'wei'],
  ['yuyang', '漁陽', 'Yuyang', 'youzhou', 117.2, 40.6, 'hills', 0, 'wei'],
  ['youbeiping', '右北平', 'Youbeiping', 'youzhou', 118.6, 40.3, 'hills', 0, 'wei'],
  ['liaoxi', '遼西', 'Liaoxi', 'youzhou', 120.3, 41.0, 'hills', 0, 'wei'],
  ['liaodong', '遼東', 'Liaodong', 'youzhou', 122.9, 41.0, 'hills', 1, 'gongsun', 270],
  // 并州
  ['taiyuan', '太原', 'Taiyuan', 'bingzhou', 112.4, 37.6, 'hills', 1, 'wei'],
  ['shangdang', '上黨', 'Shangdang', 'bingzhou', 112.9, 36.3, 'mountains', 1, 'wei'],
  ['xihe', '西河', 'Xihe', 'bingzhou', 111.0, 37.6, 'hills', 0, 'wei'],
  ['yanmen', '雁門', 'Yanmen', 'bingzhou', 112.9, 39.4, 'hills', 0, 'wei'],
  ['xinxing', '新興', 'Xinxing', 'bingzhou', 112.6, 38.5, 'mountains', 0, 'wei'],
  ['yunzhong', '雲中', 'Yunzhong', 'bingzhou', 111.5, 40.6, 'plain', 0, null, 230],
  ['shangjun', '上郡', 'Shang', 'bingzhou', 109.6, 37.5, 'hills', 0, null, 220],
  // 益州
  ['hanzhong', '漢中', 'Hanzhong', 'yizhou', 107.0, 33.1, 'hills', 2, 'zhanglu'],
  ['shangyong', '上庸', 'Shangyong', 'yizhou', 110.1, 32.35, 'mountains', 1, null],
  ['baxi', '巴西', 'Baxi', 'yizhou', 106.3, 31.75, 'hills', 1, 'liuzhang'],
  ['bajun', '巴郡', 'Ba', 'yizhou', 106.9, 29.7, 'hills', 2, 'liuzhang'],
  ['badong', '巴東', 'Badong', 'yizhou', 109.4, 30.85, 'mountains', 1, 'liuzhang'],
  ['guanghan', '廣漢', 'Guanghan', 'yizhou', 104.8, 31.45, 'plain', 2, 'liuzhang'],
  ['shujun', '蜀郡', 'Shu Commandery', 'yizhou', 103.75, 30.7, 'plain', 3, 'liuzhang'],
  ['qianwei', '犍為', 'Qianwei', 'yizhou', 104.6, 29.3, 'hills', 2, 'liuzhang'],
  ['hanjia', '漢嘉', 'Hanjia', 'yizhou', 102.6, 30.0, 'mountains', 0, 'liuzhang', 200],
  ['yuexi', '越巂', 'Yuexi', 'yizhou', 102.2, 27.6, 'mountains', 1, 'liuzhang'],
  ['zangke', '牂柯', 'Zangke', 'yizhou', 106.6, 26.3, 'mountains', 1, 'liuzhang', 280],
  ['yizhoujun', '益州郡', 'Yizhou Commandery', 'yizhou', 103.0, 25.0, 'hills', 1, 'liuzhang'],
  ['yongchang', '永昌', 'Yongchang', 'yizhou', 99.6, 25.1, 'mountains', 1, 'liuzhang', 270],
  // 荊州
  ['nanyang', '南陽', 'Nanyang', 'jingzhou', 112.4, 33.05, 'plain', 2, 'wei'],
  ['xiangyang', '襄陽', 'Xiangyang', 'jingzhou', 111.95, 32.05, 'plain', 1, 'wei'],
  ['nanjun', '南郡', 'Nan', 'jingzhou', 112.0, 30.75, 'plain', 3, 'wu'],
  ['jiangxia', '江夏', 'Jiangxia', 'jingzhou', 114.0, 30.95, 'marsh', 2, 'shu'],
  ['changsha', '長沙', 'Changsha', 'jingzhou', 113.1, 27.9, 'hills', 3, 'shu'],
  ['wuling', '武陵', 'Wuling', 'jingzhou', 110.8, 28.9, 'mountains', 2, 'shu'],
  ['lingling', '零陵', 'Lingling', 'jingzhou', 111.4, 26.1, 'hills', 2, 'shu'],
  ['guiyang', '桂陽', 'Guiyang', 'jingzhou', 113.0, 25.6, 'mountains', 2, 'shu'],
  // 揚州
  ['jiujiang', '九江', 'Jiujiang', 'yangzhou', 116.9, 32.35, 'plain', 1, 'wei'],
  ['lujiang', '廬江', 'Lujiang', 'yangzhou', 116.4, 30.95, 'hills', 1, 'wu'],
  ['danyang', '丹陽', 'Danyang', 'yangzhou', 118.7, 31.3, 'hills', 3, 'wu'],
  ['wujun', '吳郡', 'Wu Commandery', 'yangzhou', 120.4, 31.2, 'marsh', 3, 'wu'],
  ['kuaiji', '會稽', 'Kuaiji', 'yangzhou', 120.6, 29.6, 'hills', 2, 'wu'],
  ['yuzhang', '豫章', 'Yuzhang', 'yangzhou', 115.9, 28.6, 'hills', 2, 'wu'],
  ['luling', '廬陵', 'Luling', 'yangzhou', 114.9, 26.9, 'hills', 1, 'wu'],
  ['poyang', '鄱陽', 'Poyang', 'yangzhou', 117.1, 29.15, 'hills', 1, 'wu'],
  ['xindu', '新都', 'Xindu', 'yangzhou', 118.6, 29.65, 'mountains', 1, 'wu'],
  ['jianan', '建安', 'Jian’an', 'yangzhou', 118.2, 26.6, 'mountains', 1, 'wu', 280],
  // 交州
  ['nanhai', '南海', 'Nanhai', 'jiaozhou', 113.6, 23.3, 'hills', 2, 'shixie'],
  ['cangwu', '蒼梧', 'Cangwu', 'jiaozhou', 111.3, 23.75, 'hills', 1, 'shixie'],
  ['yulin', '鬱林', 'Yulin', 'jiaozhou', 109.2, 23.35, 'jungle', 1, 'shixie'],
  ['hepu', '合浦', 'Hepu', 'jiaozhou', 109.3, 21.85, 'jungle', 1, 'shixie'],
  ['jiaozhi', '交趾', 'Jiaozhi', 'jiaozhou', 105.9, 21.1, 'jungle', 2, 'shixie', 230],
  ['jiuzhen', '九真', 'Jiuzhen', 'jiaozhou', 105.6, 19.8, 'jungle', 1, 'shixie', 200],
];

// Seats of government (郡府) where troops are raised at the start: the 郡 of the capitals and great cities.
const SEATS = ['yingchuan', 'henan', 'weijun', 'jingzhao', 'nanyang', 'jiujiang', 'danyang', 'wujun', 'nanjun', 'changsha', 'jiangxia',
  'shujun', 'hanzhong', 'longxi', 'nanhai'];

// Walled cities: [id, 中文, English, 郡, lon, lat]
const CITIES = [
  ['luoyang', '洛陽', 'Luoyang', 'henan', 112.63, 34.72], ['xu', '許', 'Xu', 'yingchuan', 113.82, 34.03],
  ['ye', '鄴', 'Ye', 'weijun', 114.33, 36.32], ['changan', '長安', 'Chang’an', 'jingzhao', 108.94, 34.3],
  ['chengdu', '成都', 'Chengdu', 'shujun', 104.07, 30.67], ['jianye', '建業', 'Jianye', 'danyang', 118.78, 32.04],
  ['xiangyangcity', '襄陽', 'Xiangyang', 'xiangyang', 112.14, 32.04], ['jiangling', '江陵', 'Jiangling', 'nanjun', 112.19, 30.35],
  ['hefei', '合肥', 'Hefei', 'jiujiang', 117.25, 31.85], ['wan', '宛', 'Wan', 'nanyang', 112.53, 33.0],
  ['shouchun', '壽春', 'Shouchun', 'jiujiang', 116.78, 32.57], ['nanzheng', '南鄭', 'Nanzheng', 'hanzhong', 107.03, 33.07],
];

// Borders that are passes: [郡, 郡, id, 中文, English, lon, lat]. A pass also makes a link where the grid
// found none, or where a ridge would otherwise close the border.
const PASSES = [
  ['hongnong', 'jingzhao', 'tongguan', '潼關', 'Tong Pass', 110.25, 34.6],
  ['henan', 'hongnong', 'hangu', '函谷關', 'Hangu Pass', 112.1, 34.72],
  ['nanyang', 'jingzhao', 'wuguan', '武關', 'Wu Pass', 110.6, 33.6],
  ['hanzhong', 'fufeng', 'xiegu', '斜谷', 'Xie Valley', 107.4, 34.05],
  ['hanzhong', 'jingzhao', 'ziwu', '子午谷', 'Ziwu Valley', 108.7, 33.75],
  ['hanzhong', 'wudu', 'yangping', '陽平關', 'Yangping Pass', 106.1, 33.15],
  ['hanzhong', 'guanghan', 'jiange', '劍閣', 'Jiange Pass', 105.55, 32.25],
  ['hanzhong', 'baxi', 'micang', '米倉道', 'Micang Road', 106.8, 32.45],
  ['wudu', 'guanghan', 'yinping', '陰平道', 'Yinping Road', 104.9, 32.6],
  ['badong', 'nanjun', 'yiling', '夷陵', 'Yiling', 111.3, 30.75],
  ['changshan', 'taiyuan', 'jingxing', '井陘', 'Jingxing Pass', 113.95, 38.05],
  ['shangdang', 'weijun', 'huguan', '壺關', 'Hu Pass', 113.35, 36.2],
  ['shangdang', 'henei', 'tianjing', '天井關', 'Tianjing Pass', 112.95, 35.55],
  ['yanmen', 'xinxing', 'gouzhu', '句注', 'Gouzhu Pass', 112.85, 39.05],
  ['shanggu', 'guangyang', 'juyong', '居庸關', 'Juyong Pass', 116.05, 40.3],
];
// Crossings of the 長江 below 夷陵 that armies can make without boats: [郡, 郡, id, 中文, English, lon, lat].
// They are river borders (the crossing ends the move; the defender gets the river bonus).
const FORDS = [
  ['nanjun', 'wuling', 'gongan', '公安', 'Gong’an', 112.2, 30.05],
  ['jiangxia', 'changsha', 'chibi', '赤壁', 'Red Cliffs', 113.9, 29.85],
  ['lujiang', 'yuzhang', 'xunyang', '尋陽', 'Xunyang', 115.95, 29.75],
  ['jiujiang', 'danyang', 'niuzhu', '牛渚', 'Niuzhu', 118.45, 31.6],
  ['guangling', 'danyang', 'jingkou', '京口', 'Jingkou', 119.45, 32.2],
];
// Fords on other rivers: the crossing does not end the move and gives no bonus.
const EASY_FORDS = [['henan', 'henei']]; // 孟津
// Links to add or remove by hand after the grid: mountain borders the ridges below do not cover.
// 廣陵–吳郡: the barrier traced from the river's centre line stops short of the wide estuary.
const NO_LINK = [['guangling', 'wujun']];
const EXTRA_LINK = [];

// Mountain ridges that 郡 cannot grow across, and that close the border between the 郡 on either side
// unless a pass crosses there. [name, line]
const RIDGES = [
  ['秦嶺', [[104.6, 34.25], [105.6, 34.1], [106.8, 34.15], [107.8, 34.0], [108.8, 33.85], [109.8, 33.8], [110.7, 33.85]]],
  ['大巴山', [[105.9, 32.35], [107.0, 32.45], [108.3, 32.05], [109.4, 31.6], [110.4, 31.35]]],
];
// The 長江 from 夷陵 to the sea is a barrier too; above 夷陵 it is crossed like any river.
const YANGTZE_BARRIER_FROM = 111.3;

// Navigable water: stretches of the 長江 and the 漢水, and the seas.
// [id, 中文, English, river name in Natural Earth, lon from, lon to, label lon, label lat]
const REACHES = [
  ['r_ba', '巴江', 'Ba River', 'Yangtze', 104.5, 109.4, 107.6, 29.9],
  ['r_xia', '三峽', 'Three Gorges', 'Yangtze', 109.4, 111.35, 110.4, 31.2],
  ['r_jing', '荊江', 'Jing River', 'Yangtze', 111.35, 113.3, 112.5, 29.95],
  ['r_xiakou', '夏口', 'Xiakou', 'Yangtze', 113.3, 115.3, 114.6, 30.4],
  ['r_xunyang', '潯陽江', 'Xunyang River', 'Yangtze', 115.3, 117.4, 116.4, 30.0],
  ['r_ruxu', '濡須', 'Ruxu', 'Yangtze', 117.4, 119.2, 118.2, 31.45],
  ['r_jiangkou', '江口', 'River Mouth', 'Yangtze', 119.2, 122.0, 120.4, 32.1],
  ['r_han', '漢水', 'Han River', 'Han', 111.6, 114.3, 113.2, 31.0],
];
const REACH_LINKS = [['r_ba', 'r_xia'], ['r_xia', 'r_jing'], ['r_jing', 'r_xiakou'], ['r_xiakou', 'r_xunyang'],
  ['r_xunyang', 'r_ruxu'], ['r_ruxu', 'r_jiangkou'], ['r_han', 'r_xiakou'], ['r_jiangkou', 's_east']];
// [id, 中文, English, seed lon, lat]
const SEAS = [
  ['s_bohai', '渤海', 'Bohai Sea', 120.0, 39.0],
  ['s_yellow', '黃海', 'Yellow Sea', 123.0, 35.0],
  ['s_east', '東海', 'East Sea', 123.0, 29.5],
  ['s_strait', '夷洲海峽', 'Yizhou Strait', 119.8, 24.3],
  ['s_south', '南海', 'South Sea', 115.5, 20.5],
  ['s_tonkin', '交趾海', 'Gulf of Jiaozhi', 107.8, 19.8],
];
// Rivers drawn on the board (Natural Earth names) and the ones whose crossings are river borders.
const DRAW_RIVERS = ['Yangtze', 'Huang', 'Yellow', 'Han', 'Huai', 'Wei', 'Fen', 'Xiang', 'Gan', 'Jialing', 'Min', 'Liao',
  'Xi', 'Yuan', 'Bei', 'Hongshui', 'Luan', 'Yongding', 'Wu', 'Jing', 'Dadu', 'Yalong', 'Za', 'Red', 'Zi', 'Ying', 'Fuchun'];
const BORDER_RIVERS = ['Yangtze', 'Huang', 'Yellow', 'Han', 'Huai', 'Wei'];
// Land left out of play: 夷洲 (Taiwan) and 珠崖 (Hainan), abandoned by the Han.
const OFF_BOARD = [[119.5, 21.5, 122.5, 25.5], [108.0, 17.5, 111.5, 20.13]];

// ---------- grid ----------
const RES = 0.05, LON0 = 93.0, LAT1 = 46.0, NX = Math.round((128.0 - LON0) / RES), NY = Math.round((LAT1 - 14.0) / RES);
const lonOf = i => LON0 + (i + .5) * RES, latOf = j => LAT1 - (j + .5) * RES;
const cellAt = (lon, lat) => { const i = Math.floor((lon - LON0) / RES), j = Math.floor((LAT1 - lat) / RES); return j * NX + i; };
const N = NX * NY;
const land = new Uint8Array(N);
function fillPolygon(rings, val, arr) {
  const rows = new Map();
  for (const r of rings) for (let k = 0; k < r.length - 1; k++) {
    const [x1, y1] = r[k], [x2, y2] = r[k + 1];
    if (y1 === y2) continue;
    const ylo = Math.min(y1, y2), yhi = Math.max(y1, y2);
    for (let j = Math.max(0, Math.ceil((LAT1 - yhi) / RES - .5)); j <= Math.min(NY - 1, Math.floor((LAT1 - ylo) / RES - .5)); j++) {
      const y = latOf(j); if (y < ylo || y >= yhi) continue;
      (rows.get(j) ?? rows.set(j, []).get(j)).push(x1 + (y - y1) / (y2 - y1) * (x2 - x1));
    }
  }
  for (const [j, xs] of rows) {
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2)
      for (let i = Math.max(0, Math.ceil((xs[k] - LON0) / RES - .5)); i < NX && lonOf(i) < xs[k + 1]; i++) arr[j * NX + i] = val;
  }
}
const landGeo = topo.feature(landTopo, landTopo.objects.land);
for (const f of landGeo.features) {
  const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
  for (const p of polys) {
    const bb = turf.bbox(turf.polygon(p));
    if (bb[2] < LON0 || bb[0] > 128 || bb[3] < 14 || bb[1] > LAT1) continue;
    fillPolygon(p, 1, land);
  }
}
const offBoard = new Uint8Array(N);
for (const [w, s, e, n] of OFF_BOARD) for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++)
  if (lonOf(i) >= w && lonOf(i) <= e && latOf(j) >= s && latOf(j) <= n) offBoard[j * NX + i] = 1;

// rivers, as Natural Earth lines (several features per name)
const riversGeo = readGeo('ne_10m_rivers_lake_centerlines.geojson');
const inView = f => f.geometry && (f.geometry.type === 'LineString' ? [f.geometry.coordinates] : f.geometry.coordinates)
  .some(l => l.some(([x, y]) => x > LON0 && x < 128 && y > 14 && y < LAT1));
const riverLines = name => riversGeo.features.filter(f => f.properties.name_en === name || f.properties.name === name).filter(inView)
  .flatMap(f => f.geometry.type === 'LineString' ? [f.geometry.coordinates] : f.geometry.coordinates);
const yangtze = riverLines('Yangtze');
if (!yangtze.length) throw new Error('no Yangtze in the Natural Earth file');

// barrier cells: a 4-connected trace of a line, so growth cannot slip diagonally through it
const barrier = new Uint8Array(N);
function trace(line, arr, val, test = () => true) {
  for (let k = 0; k < line.length - 1; k++) {
    const [x1, y1] = line[k], [x2, y2] = line[k + 1];
    if (!test(x1, y1) && !test(x2, y2)) continue;
    const steps = Math.ceil(Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1)) / (RES / 3));
    let prev = -1;
    for (let s = 0; s <= steps; s++) {
      const x = x1 + (x2 - x1) * s / steps, y = y1 + (y2 - y1) * s / steps, c = cellAt(x, y);
      if (prev >= 0 && c !== prev && (c % NX) !== (prev % NX) && Math.floor(c / NX) !== Math.floor(prev / NX))
        arr[Math.floor(prev / NX) * NX + (c % NX)] = val; // fill the corner between diagonal steps
      arr[c] = val; prev = c;
    }
  }
}
for (const l of yangtze) trace(l, barrier, 1, x => x >= YANGTZE_BARRIER_FROM);
for (const [, l] of RIDGES) trace(l, barrier, 2);

// ---------- grow the 郡: shortest distance from each seed, in km, not crossing barriers ----------
const owner = new Int16Array(N).fill(-1), dist = new Float64Array(N).fill(Infinity);
const heap = []; // [d, cell, k]
const push = (x) => { heap.push(x); let i = heap.length - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
J.forEach((j, k) => {
  const c = cellAt(j[4], j[5]);
  if (!land[c]) throw new Error('seed in the sea: ' + j[0]);
  if (barrier[c]) throw new Error('seed on a barrier: ' + j[0]);
  dist[c] = 0; push([0, c, k]);
});
const KM = 111.2 * RES;
while (heap.length) {
  const [d, c, k] = pop();
  if (d > dist[c] || owner[c] >= 0) continue;
  owner[c] = k;
  const i = c % NX, j = (c - i) / NX, dx = KM * Math.cos(latOf(j) * Math.PI / 180), radius = J[k][9] ?? 260;
  for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
    if (!di && !dj) continue;
    const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= NX || jj >= NY) continue;
    const n = jj * NX + ii;
    if (!land[n] || offBoard[n] || barrier[n] || owner[n] >= 0) continue;
    if (di && dj && (barrier[j * NX + ii] || barrier[jj * NX + i])) continue; // no corner-cutting past a barrier
    const nd = d + Math.hypot(di * dx, dj * KM);
    if (nd > radius || nd >= dist[n]) continue;
    dist[n] = nd; push([nd, n, k]);
  }
}
// barrier cells join the 郡 beside them, so the board has no gaps along rivers and ridges
const onBarrier = new Int16Array(N).fill(0);
for (let pass = 0; pass < 3; pass++) for (let c = 0; c < N; c++) {
  if (owner[c] >= 0 || !barrier[c] || !land[c]) continue;
  const i = c % NX, j = (c - i) / NX;
  let best = -1, bd = Infinity;
  for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const n = (j + dj) * NX + i + di; if (n < 0 || n >= N) continue;
    if (owner[n] >= 0 && !onBarrier[n] && dist[n] < bd) { bd = dist[n]; best = owner[n]; }
  }
  if (best >= 0) { owner[c] = best; onBarrier[c] = barrier[c]; dist[c] = bd; }
}

// ---------- seas: water cells grown from sea seeds ----------
const sea = new Int16Array(N).fill(-1); const q = [];
SEAS.forEach(([id, , , lon, lat], z) => { const c = cellAt(lon, lat); if (land[c]) throw new Error('sea seed on land ' + id); sea[c] = z; q.push(c); });
for (let h = 0; h < q.length; h++) {
  const c = q[h], i = c % NX, j = (c - i) / NX;
  for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= NX || jj >= NY) continue;
    const n = jj * NX + ii; if (land[n] || sea[n] >= 0) continue; sea[n] = sea[c]; q.push(n);
  }
}

// ---------- links ----------
const key = (a, b) => a < b ? a + '|' + b : b + '|' + a;
const shared = new Map(); // pair -> {edges, barrier1 (Yangtze), barrier2 (ridge)}
for (let c = 0; c < N; c++) {
  const a = owner[c]; if (a < 0) continue;
  const i = c % NX;
  for (const n of [i + 1 < NX ? c + 1 : -1, c + NX < N ? c + NX : -1]) {
    if (n < 0) continue; const b = owner[n]; if (b < 0 || b === a) continue;
    const kk = key(J[a][0], J[b][0]); const e = shared.get(kk) ?? shared.set(kk, { edges: 0, river: 0, ridge: 0 }).get(kk);
    e.edges++;
    const br = Math.max(onBarrier[c], onBarrier[n]);
    if (br === 1) e.river++; if (br === 2) e.ridge++;
  }
}
const ID = Object.fromEntries(J.map((j, k) => [j[0], k]));
for (const [a, b] of [...PASSES, ...FORDS, ...EASY_FORDS]) for (const x of [a, b]) if (!(x in ID)) throw new Error('unknown 郡 ' + x);
const passAt = new Map(PASSES.map(p => [key(p[0], p[1]), p])), fordAt = new Map(FORDS.map(f => [key(f[0], f[1]), f]));
const easyFord = new Set(EASY_FORDS.map(([a, b]) => key(a, b)));
const noLink = new Set(NO_LINK.map(([a, b]) => key(a, b)));
const links = [], borders = [], closed = [];
const seat = id => [J[ID[id]][4], J[ID[id]][5]];
const crosses = (a, b, lines) => lines.some(l => l.length > 1 && turf.booleanIntersects(turf.lineString([seat(a), seat(b)]), turf.lineString(l)));
const borderRivers = BORDER_RIVERS.flatMap(riverLines);
for (const [kk, e] of shared) {
  const [a, b] = kk.split('|');
  if (e.edges < 3 || noLink.has(kk)) continue; // touching at a corner is not a border
  const pass = passAt.get(kk), ford = fordAt.get(kk);
  const blocked = (e.river + e.ridge) / e.edges > .5;
  if (blocked && !pass && !ford) { closed.push(kk + (e.river > e.ridge ? ' (長江)' : ' (ridge)')); continue; }
  links.push([a, b]);
  if (pass) borders.push({ a, b, kind: 'pass', name: pass[3], point: pass[2] });
  else if (ford) borders.push({ a, b, kind: 'river', name: '長江', point: ford[2] });
  else if (crosses(a, b, borderRivers)) borders.push({ a, b, kind: 'river', ...(easyFord.has(kk) ? { ford: true } : {}) });
}
for (const p of PASSES) if (!links.some(([a, b]) => key(a, b) === key(p[0], p[1]))) {
  links.push([p[0], p[1]]); borders.push({ a: p[0], b: p[1], kind: 'pass', name: p[3], point: p[2] });
}
for (const f of FORDS) if (!links.some(([a, b]) => key(a, b) === key(f[0], f[1]))) {
  links.push([f[0], f[1]]); borders.push({ a: f[0], b: f[1], kind: 'river', name: '長江', point: f[2] });
}
for (const [a, b] of EXTRA_LINK) links.push([a, b]);

// coasts: a 郡 touching a sea zone
const seaLand = new Set(), seaSea = new Set();
for (let c = 0; c < N; c++) {
  const z = sea[c]; if (z < 0) continue;
  const i = c % NX, j = (c - i) / NX;
  for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
    const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= NX || jj >= NY) continue;
    const n = jj * NX + ii;
    if (owner[n] >= 0) seaLand.add(SEAS[z][0] + '|' + J[owner[n]][0]);
    if (sea[n] >= 0 && sea[n] !== z && !(di && dj)) seaSea.add(key(SEAS[z][0], SEAS[sea[n]][0]));
  }
}
// river reaches: the 郡 within two cells of the river line along the stretch
const reachLines = REACHES.map(([, , , river, from, to]) => riverLines(river).flatMap(l => {
  const out = []; let cur = [];
  for (const p of l) { if (p[0] >= from && p[0] <= to && !(river === 'Han' && p[1] > 32.3)) cur.push(p); else if (cur.length) { out.push(cur); cur = []; } }
  if (cur.length) out.push(cur);
  return out.filter(x => x.length > 1);
}));
REACHES.forEach(([id], r) => {
  if (!reachLines[r].length) throw new Error('empty reach ' + id);
  const mark = new Uint8Array(N); for (const l of reachLines[r]) trace(l, mark, 1);
  for (let c = 0; c < N; c++) if (mark[c]) {
    const i = c % NX, j = (c - i) / NX;
    for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) {
      const n = (j + dj) * NX + i + di; if (n >= 0 && n < N && owner[n] >= 0) seaLand.add(id + '|' + J[owner[n]][0]);
    }
  }
});
for (const [a, b] of REACH_LINKS) seaSea.add(key(a, b));

// ---------- projection and drawing ----------
const VIEW = [96.8, 17.6, 124.6, 43.6];
const range = (a, b, st) => { const o = []; for (let x = a; st > 0 ? x < b : x > b; x += st) o.push(+x.toFixed(6)); return o; };
const proj = d3.geoConicEqualArea().parallels([25, 40]).rotate([-110, 0]);
const viewOutline = turf.polygon([[[VIEW[0], VIEW[1]], ...range(VIEW[0], VIEW[2] + .01, .5).map(x => [x, VIEW[1]]), [VIEW[2], VIEW[3]],
  ...range(VIEW[2], VIEW[0] - .01, -.5).map(x => [x, VIEW[3]]), [VIEW[0], VIEW[1]]]]);
const W = 2400;
proj.fitWidth(W, turf.rewind(viewOutline, { reverse: true }));
const [[, y0], [, y1]] = d3.geoPath(proj).bounds(turf.rewind(viewOutline, { reverse: true }));
const H = Math.ceil(y1 - y0);
proj.translate([proj.translate()[0], proj.translate()[1] - y0]);
const pr = ([lon, lat]) => proj([lon, lat]).map(v => Math.round(v * 10) / 10);
const gp = d3.geoPath(proj).digits(1);
// a grid mask outlined in projected coordinates
function outline(test) {
  const mask = new Float64Array(N); for (let c = 0; c < N; c++) mask[c] = test(c) ? 1 : 0;
  const mp = contours().size([NX, NY]).thresholds([.5])(mask)[0];
  let d = '';
  for (const poly of mp.coordinates) for (const ring of poly) {
    const pts = ring.map(([gx, gy]) => pr([LON0 + gx * RES, LAT1 - gy * RES]));
    const keep = pts.filter((p, k) => !k || Math.abs(p[0] - pts[k - 1][0]) + Math.abs(p[1] - pts[k - 1][1]) > .8);
    if (keep.length > 2) d += 'M' + keep.map(p => p[0] + ' ' + p[1]).join('L') + 'Z';
  }
  return d;
}
// label point: the cell deepest inside the mask
function deepest(test) {
  const dd = new Int16Array(N).fill(-1), qq = [];
  for (let c = 0; c < N; c++) if (test(c)) {
    const i = c % NX;
    const edge = [c - 1, c + 1, c - NX, c + NX].some((n, k) => n < 0 || n >= N || (k < 2 && Math.floor(n / NX) !== Math.floor(c / NX)) || !test(n));
    if (edge) { dd[c] = 0; qq.push(c); } void i;
  }
  for (let h = 0; h < qq.length; h++) for (const n of [qq[h] - 1, qq[h] + 1, qq[h] - NX, qq[h] + NX]) if (n >= 0 && n < N && test(n) && dd[n] < 0) { dd[n] = dd[qq[h]] + 1; qq.push(n); }
  let best = -1, bi = -1; for (const c of qq) if (dd[c] > best) { best = dd[c]; bi = c; }
  return [lonOf(bi % NX), latOf(Math.floor(bi / NX))];
}
const cityOf = Object.fromEntries(J.map(j => [j[0], []]));
for (const [id, zh, , jun, lon, lat] of CITIES) {
  if (owner[cellAt(lon, lat)] !== ID[jun]) console.warn(`city ${zh} is not inside ${jun} on the grid`);
  cityOf[jun].push({ id, name: zh, kind: 'city', ...Object.fromEntries(['x', 'y'].map((k, i) => [k, pr([lon, lat])[i]])) });
}
for (const [a, , id, zh, , lon, lat] of PASSES) cityOf[a].push({ id, name: zh, kind: 'pass', ...xy(lon, lat) });
for (const [a, , id, zh, , lon, lat] of FORDS) cityOf[a].push({ id, name: zh, kind: 'ford', ...xy(lon, lat) });
function xy(lon, lat) { const [x, y] = pr([lon, lat]); return { x, y }; }

const territories = J.map(([id, zh, , region, , , terrain, ipc, holder], k) => {
  const [x, y] = pr(deepest(c => owner[c] === k));
  return { id, name: zh, owner: holder, ipc, ic: SEATS.includes(id), island: false, d: outline(c => owner[c] === k), x, y, terrain, region, points: cityOf[id] };
});
const seaZones = SEAS.map(([id, zh], z) => { const [x, y] = pr(deepest(c => sea[c] === z)); return { id, name: zh, d: outline(c => sea[c] === z), x, y, kind: 'sea' }; });
const riverZones = REACHES.map(([id, zh, , , , , lon, lat], r) => {
  const parts = reachLines[r].map(l => turf.buffer(turf.lineString(l), 7, { units: 'kilometers' }));
  const u = parts.length > 1 ? turf.union(turf.featureCollection(parts)) : parts[0];
  return { id, name: zh, d: gp(turf.rewind(u, { reverse: true })), ...xy(lon, lat), kind: 'river' };
});
const regionD = r => outline(c => owner[c] >= 0 && J[owner[c]][3] === r);
const regions = REGIONS.map(([id, zh, , bonus]) => {
  const [x, y] = pr(deepest(c => owner[c] >= 0 && J[owner[c]][3] === id));
  return { id, name: zh, spaces: J.filter(j => j[3] === id).map(j => j[0]), bonus, x, y };
});
const lakes = readGeo('ne_10m_lakes.geojson').features.filter(f => {
  const [w, s, e, n] = turf.bbox(f); return e > VIEW[0] && w < VIEW[2] && n > VIEW[1] && s < VIEW[3] && turf.area(f) > 4e8;
});
const rivers = DRAW_RIVERS.flatMap(riverLines).map(l => gp({ type: 'LineString', coordinates: l })).join('');
const out = {
  w: W, h: H,
  territories, zones: [...seaZones, ...riverZones],
  neutral: outline(c => land[c] && owner[c] < 0),
  graticule: gp(d3.geoGraticule().step([5, 5]).extent([[90, 10], [130, 50]])()),
  landLinks: links,
  seaLand: [...seaLand].map(s => s.split('|')),
  seaSea: [...seaSea].map(s => s.split('|')),
  canals: [],
  regions, borders,
  rivers: rivers + lakes.map(f => gp(f)).join(''),
  regionLines: REGIONS.map(([id]) => regionD(id)).join(''),
};
const dir = path.join(here, '..', 'src', 'scenarios', 'sanguo');
writeFileSync(path.join(dir, 'map.json'), JSON.stringify(out));
// names for the locale files
const names = { 'zh-Hant': {}, en: {} };
const put = (id, zh, en) => { names['zh-Hant']['place.' + id] = zh; names.en['place.' + id] = en; };
for (const j of J) put(j[0], j[1], j[2]);
for (const c of CITIES) put(c[0], c[1], c[2]);
for (const p of [...PASSES, ...FORDS]) put(p[2], p[3], p[4]);
for (const r of REACHES) put(r[0], r[1], r[2]);
for (const s of SEAS) put(s[0], s[1], s[2]);
for (const r of REGIONS) { names['zh-Hant']['region.' + r[0]] = r[1]; names.en['region.' + r[0]] = r[2]; }
writeFileSync(path.join(dir, 'places.json'), JSON.stringify(names, null, 1) + '\n');

// ---------- report ----------
const deg = {}; for (const [a, b] of links) { deg[a] = (deg[a] ?? 0) + 1; deg[b] = (deg[b] ?? 0) + 1; }
console.log(`郡 ${territories.length}, seas ${seaZones.length}, river reaches ${riverZones.length}, land links ${links.length}, borders ${borders.length} (${borders.filter(b => b.kind === 'pass').length} passes), coast/river links ${out.seaLand.length}, ${(JSON.stringify(out).length / 1024).toFixed(0)} KB`);
console.log('closed by 長江 or ridge:', closed.join(', '));
console.log('river borders:', borders.filter(b => b.kind === 'river').map(b => b.a + '-' + b.b + (b.ford ? '(ford)' : '') + (b.point ? '@' + b.point : '')).join(' '));
console.log('neighbours:', J.map(j => j[0] + ':' + (deg[j[0]] ?? 0)).join(' '));
const small = J.map((j, k) => [j[0], owner.reduce((a, o) => a + (o === k ? 1 : 0), 0)]).filter(([, n]) => n < 400);
console.log('small 郡 (cells):', small.map(x => x.join(':')).join(' '));
const isolated = J.filter(j => !deg[j[0]]).map(j => j[0]); if (isolated.length) console.log('NO LAND LINKS:', isolated.join(' '));
const coastal = new Set(out.seaLand.map(s => s[1]));
console.log('on water:', J.filter(j => coastal.has(j[0])).length);
