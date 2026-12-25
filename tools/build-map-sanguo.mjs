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
import { buildMap } from './mapkit.mjs';
const neDir = process.argv[2];
if (!neDir) { console.error('usage: node tools/build-map-sanguo.mjs <Natural Earth GeoJSON folder>'); process.exit(1); }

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
const BARRIER = { river: 'Yangtze', fromLon: 111.3 }, FORD_RIVER = '長江';

// Navigable water: stretches of the 長江 and the 漢水, and the seas.
// [id, 中文, English, river name in Natural Earth, lon from, lon to, label lon, label lat, max lat]
const REACHES = [
  ['r_ba', '巴江', 'Ba River', 'Yangtze', 104.5, 109.4, 107.6, 29.9],
  ['r_xia', '三峽', 'Three Gorges', 'Yangtze', 109.4, 111.35, 110.4, 31.2],
  ['r_jing', '荊江', 'Jing River', 'Yangtze', 111.35, 113.3, 112.5, 29.95],
  ['r_xiakou', '夏口', 'Xiakou', 'Yangtze', 113.3, 115.3, 114.6, 30.4],
  ['r_xunyang', '潯陽江', 'Xunyang River', 'Yangtze', 115.3, 117.4, 116.4, 30.0],
  ['r_ruxu', '濡須', 'Ruxu', 'Yangtze', 117.4, 119.2, 118.2, 31.45],
  ['r_jiangkou', '江口', 'River Mouth', 'Yangtze', 119.2, 122.0, 120.4, 32.1],
  ['r_han', '漢水', 'Han River', 'Han', 111.6, 114.3, 113.2, 31.0, 32.3],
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

const VIEW = [96.8, 17.6, 124.6, 43.6];

buildMap(neDir, { ERA: 'sanguo', REGIONS, J, SEATS, CITIES, PASSES, FORDS, EASY_FORDS, NO_LINK, EXTRA_LINK, RIDGES, BARRIER, FORD_RIVER,
  REACHES, REACH_LINKS, SEAS, DRAW_RIVERS, BORDER_RIVERS, OFF_BOARD, VIEW });
