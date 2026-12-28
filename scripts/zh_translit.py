"""Comprehensive Chinese country dictionary, Big 5 club overrides, and phonetic football name transliterator."""

import re
import unicodedata

COUNTRY_ZH = {
    "England": "英格兰", "France": "法国", "Spain": "西班牙", "Germany": "德国", "Italy": "意大利",
    "Brazil": "巴西", "Argentina": "阿根廷", "Portugal": "葡萄牙", "Netherlands": "荷兰", "Belgium": "比利时",
    "Croatia": "克罗地亚", "Uruguay": "乌拉圭", "Colombia": "哥伦比亚", "Chile": "智利", "Mexico": "墨西哥",
    "United States": "美国", "Canada": "加拿大", "Japan": "日本", "Korea, South": "韩国", "South Korea": "韩国",
    "China": "中国", "Australia": "澳大利亚", "Norway": "挪威", "Sweden": "瑞典", "Denmark": "丹麦",
    "Finland": "芬兰", "Iceland": "冰岛", "Switzerland": "瑞士", "Austria": "奥地利", "Poland": "波兰",
    "Czech Republic": "捷克", "Slovakia": "斯洛伐克", "Hungary": "匈牙利", "Romania": "罗马尼亚",
    "Serbia": "塞尔维亚", "Bosnia-Herzegovina": "波黑", "Slovenia": "斯洛文尼亚", "Montenegro": "黑山",
    "North Macedonia": "北马其顿", "Albania": "阿尔巴尼亚", "Kosovo": "科索沃", "Bulgaria": "保加利亚",
    "Greece": "希腊", "Turkey": "土耳其", "Ukraine": "乌克兰", "Russia": "俄罗斯", "Belarus": "白俄罗斯",
    "Georgia": "格鲁吉亚", "Armenia": "亚美尼亚", "Israel": "以色列", "Scotland": "苏格兰", "Wales": "威尔士",
    "Ireland": "爱尔兰", "Northern Ireland": "北爱尔兰", "Morocco": "摩洛哥", "Senegal": "塞内加尔",
    "Nigeria": "尼日利亚", "Cameroon": "喀麦隆", "Ghana": "加纳", "Cote d'Ivoire": "科特迪瓦",
    "Ivory Coast": "科特迪瓦", "Egypt": "埃及", "Algeria": "阿尔及利亚", "Tunisia": "突尼斯", "Mali": "马里",
    "Guinea": "几内亚", "Burkina Faso": "布基纳法索", "DR Congo": "民主刚果", "Congo": "刚果",
    "Gabon": "加蓬", "South Africa": "南非", "Angola": "安哥拉", "Cape Verde": "佛得角", "Gambia": "冈比亚",
    "Ecuador": "厄瓜多尔", "Paraguay": "巴拉圭", "Peru": "秘鲁", "Venezuela": "委内瑞拉", "Bolivia": "玻利维亚",
    "Costa Rica": "哥斯达黎加", "Jamaica": "牙买加", "Honduras": "洪都拉斯", "Panama": "巴拿马",
    "Iran": "伊朗", "Saudi Arabia": "沙特阿拉伯", "Qatar": "卡塔尔", "Iraq": "伊拉克", "Uzbekistan": "乌兹别克斯坦",
    "New Zealand": "新西兰", "Republic of Ireland": "爱尔兰", "The Gambia": "冈比亚", "Guinea-Bissau": "几内亚比绍",
    "Equatorial Guinea": "赤道几内亚", "Togo": "多哥", "Benin": "贝宁", "Zambia": "赞比亚", "Zimbabwe": "津巴布韦",
    "Mozambique": "莫桑比克", "Kenya": "Kenya", "Libya": "利比亚", "Comoros": "科摩罗", "Madagascar": "马达加斯加",
    "Estonia": "爱沙尼亚", "Latvia": "拉脱维亚", "Lithuania": "立陶宛", "Luxembourg": "卢森堡", "Cyprus": "塞浦路斯",
    "Malta": "马耳他", "Moldova": "摩尔多瓦", "Kazakhstan": "哈萨克斯坦", "Azerbaijan": "阿塞拜疆",
    "Suriname": "苏里南", "Curacao": "库拉索", "Martinique": "马提尼克", "Guadeloupe": "瓜德罗普",
    "Haiti": "海地", "Dominican Republic": "多米尼加", "Guatemala": "危地马拉", "El Salvador": "萨尔瓦多",
    "Trinidad and Tobago": "特立尼达和多巴哥", "Philippines": "菲律宾", "Indonesia": "印度尼西亚",
    "Thailand": "泰国", "Vietnam": "越南", "India": "印度", "Syria": "叙利亚", "Jordan": "约旦",
    "Lebanon": "黎巴嫩", "Palestine": "巴勒斯坦", "United Arab Emirates": "阿联酋", "World": "全球", "Other": "其他",
    "Afghanistan": "阿富汗", "American Virgin Islands": "美属维尔京群岛", "Andorra": "安道尔",
    "Antigua and Barbuda": "安提瓜和巴布达", "Aruba": "阿鲁巴", "Bahrain": "巴林", "Bangladesh": "孟加拉国",
    "Barbados": "巴巴多斯", "Belize": "伯利兹", "Bermuda": "百慕大", "Bonaire": "博奈尔",
    "Botswana": "博茨瓦纳", "British Virgin Islands": "英属维尔京群岛", "Brunei Darussalam": "文莱",
    "Burundi": "布隆迪", "Central African Republic": "中非", "Chad": "乍得", "Chinese Taipei": "中国台北",
    "Cuba": "古巴", "Djibouti": "吉布提", "Dominica": "多米尼克", "Eritrea": "厄立特里亚",
    "Ethiopia": "埃塞俄比亚", "Faroe Islands": "法罗群岛", "Fiji": "斐济", "French Guiana": "法属圭亚那",
    "Gibraltar": "直布罗陀", "Grenada": "格林纳达", "Guam": "关岛", "Guernsey": "根西",
    "Guyana": "圭亚那", "Hongkong": "中国香港", "Isle of Man": "马恩岛", "Jersey": "泽西",
    "Korea": "韩国", "Kuwait": "科威特", "Kyrgyzstan": "吉尔吉斯斯坦", "Laos": "老挝",
    "Lesotho": "莱索托", "Liberia": "利比里亚", "Liechtenstein": "列支敦士登", "Macao": "中国澳门",
    "Malawi": "马拉维", "Malaysia": "马来西亚", "Mauritania": "毛里塔尼亚", "Mauritius": "毛里求斯",
    "Montserrat": "蒙特塞拉特", "Namibia": "纳米比亚", "Neukaledonien": "新喀里多尼亚",
    "Nicaragua": "尼加拉瓜", "Niger": "尼日尔", "Oman": "阿曼", "Pakistan": "巴基斯坦",
    "Puerto Rico": "波多黎各", "Rwanda": "卢旺达", "Réunion": "留尼汪", "Saint-Martin": "圣马丁",
    "San Marino": "圣马力诺", "Sao Tome and Principe": "圣多美和普林西比", "Seychelles": "塞舌尔",
    "Sierra Leone": "塞拉利昂", "Singapore": "新加坡", "Sint Maarten": "荷属圣马丁", "Somalia": "索马里",
    "Southern Sudan": "南苏丹", "Sri Lanka": "斯里兰卡", "St. Kitts & Nevis": "圣基茨和尼维斯",
    "St. Lucia": "圣卢西亚", "St. Vincent & Grenadinen": "圣文森特和格林纳丁斯", "Sudan": "苏丹",
    "Tahiti": "塔希提", "Tajikistan": "塔吉克斯坦", "Tanzania": "坦桑尼亚", "Timor-Leste": "东帝汶",
    "Turkmenistan": "土库曼斯坦", "Turks- and Caicosinseln": "特克斯和凯科斯群岛", "Türkiye": "土耳其",
    "Uganda": "乌干达", "Unknown": "其他", "Yemen": "也门",
}
COUNTRY_ZH["Kenya"] = "肯尼亚"


def translate_country(raw: str) -> str:
    if not raw:
        return "其他"
    primary = raw.split("  ")[0].strip()
    if primary in COUNTRY_ZH:
        return COUNTRY_ZH[primary]
    for part in re.split(r"[,/|]+", raw):
        p = part.strip()
        if p in COUNTRY_ZH:
            return COUNTRY_ZH[p]
    return "其他"

# Authoritative Mainland Chinese short names for Big 5 + major clubs (overrides noisy Wikipedia titles)
CLUB_ZH_OVERRIDES = {
    985: "曼联", 281: "曼城", 31: "利物浦", 11: "阿森纳", 631: "切尔西", 148: "热刺",
    762: "纽卡斯尔联", 405: "阿斯顿维拉", 379: "西汉姆联", 1148: "布伦特福德", 1237: "布莱顿",
    873: "水晶宫", 29: "埃弗顿", 931: "富勒姆", 543: "狼队", 703: "诺丁汉森林", 989: "伯恩茅斯",
    1003: "莱斯特城", 180: "南安普顿", 1132: "伯恩利", 399: "利兹联", 350: "谢菲尔德联",
    1031: "卢顿", 677: "伊普斯维奇", 289: "桑德兰", 641: "米德尔斯堡", 1123: "诺维奇",
    1010: "沃特福德", 984: "西布朗", 512: "斯托克城", 2288: "斯旺西", 603: "卡迪夫城",
    1039: "女王公园巡游者", 1071: "维冈竞技", 164: "布莱克本", 355: "博尔顿", 337: "伯明翰",
    1181: "布莱克浦", 3008: "赫尔城", 1110: "哈德斯菲尔德", 1032: "雷丁",
    418: "皇家马德里", 131: "巴塞罗那", 13: "马德里竞技", 368: "塞维利亚", 1049: "瓦伦西亚",
    1050: "比利亚雷亚尔", 681: "皇家社会", 621: "毕尔巴鄂竞技", 150: "皇家贝蒂斯", 12321: "赫罗纳",
    940: "塞尔塔", 331: "奥萨苏纳", 3709: "赫塔费", 367: "巴列卡诺", 237: "马略卡",
    472: "拉斯帕尔马斯", 1108: "阿拉维斯", 714: "西班牙人", 366: "巴拉多利德", 16795: "格拉纳达",
    1244: "莱加内斯", 3302: "阿尔梅里亚", 2687: "加的斯", 1531: "埃尔切", 3368: "莱万特",
    1533: "埃瓦尔", 897: "拉科鲁尼亚", 1084: "马拉加", 2448: "希洪竞技", 142: "萨拉戈萨",
    46: "国际米兰", 5: "AC米兰", 506: "尤文图斯", 6195: "那不勒斯", 12: "罗马", 398: "拉齐奥",
    800: "亚特兰大", 430: "佛罗伦萨", 1025: "博洛尼亚", 416: "都灵", 410: "乌迪内斯", 252: "热那亚",
    276: "维罗纳", 1390: "卡利亚里", 749: "恩波利", 1005: "莱切", 130: "帕尔马", 2919: "蒙扎",
    1047: "科莫", 607: "威尼斯", 6574: "萨索洛", 1038: "桑普多利亚", 380: "萨勒尼塔纳",
    8970: "弗罗西诺内", 3522: "斯佩齐亚", 2239: "克雷莫纳", 458: "巴勒莫", 862: "切沃",
    27: "拜仁慕尼黑", 16: "多特蒙德", 15: "勒沃库森", 23826: "RB莱比锡", 24: "法兰克福",
    79: "斯图加特", 60: "弗赖堡", 82: "沃尔夫斯堡", 18: "门兴格拉德巴赫", 86: "不莱梅",
    533: "霍芬海姆", 39: "美因茨", 167: "奥格斯堡", 89: "柏林联合", 80: "波鸿", 2036: "海登海姆",
    35: "圣保利", 269: "荷尔斯泰因基尔", 3: "科隆", 33: "沙尔克04", 44: "柏林赫塔", 41: "汉堡",
    42: "汉诺威96", 4: "纽伦堡", 105: "达姆施塔特", 10: "比勒费尔德", 65: "菲尔特",
    583: "巴黎圣日耳曼", 162: "摩纳哥", 244: "马赛", 1041: "里昂", 1082: "里尔", 417: "尼斯",
    826: "朗斯", 273: "雷恩", 3911: "布雷斯特", 667: "斯特拉斯堡", 1421: "兰斯", 415: "图卢兹",
    995: "南特", 969: "蒙彼利埃", 618: "圣埃蒂安", 738: "勒阿弗尔", 290: "欧塞尔", 1420: "昂热",
    347: "梅斯", 1158: "洛里昂", 3524: "克莱蒙", 40: "波尔多", 1095: "特鲁瓦",
    610: "阿贾克斯", 383: "埃因霍温", 234: "费耶诺德", 294: "本菲卡", 720: "波尔图", 336: "葡萄牙体育",
    371: "凯尔特人", 124: "流浪者", 660: "顿涅茨克矿工", 409: "萨尔茨堡红牛", 2282: "布鲁日",
    141: "加拉塔萨雷", 36: "费内巴切", 114: "贝西克塔斯", 683: "奥林匹亚科斯",
    69261: "迈阿密国际", 18544: "利雅得胜利", 1114: "利雅得新月", 123: "已退役", 515: "自由球员",
}

# Common football surnames & given names for ultra-clean fallback transliteration
WORD_ZH = {
    "silva": "席尔瓦", "santos": "桑托斯", "oliveira": "奥利维拉", "souza": "索萨", "pereira": "佩雷拉",
    "costa": "科斯塔", "rodrigues": "罗德里格斯", "rodriguez": "罗德里格斯", "martinez": "马丁内斯",
    "garcia": "加西亚", "lopez": "洛佩斯", "gonzalez": "冈萨雷斯", "hernandez": "埃尔南德斯",
    "perez": "佩雷斯", "sanchez": "桑切斯", "ramirez": "拉米雷斯", "torres": "托雷斯", "flores": "弗洛雷斯",
    "rivera": "里维拉", "gomez": "戈麦斯", "diaz": "迪亚斯", "morales": "莫拉莱斯", "ortiz": "奥尔蒂斯",
    "gutierrez": "古铁雷斯", "chavez": "查韦斯", "ramos": "拉莫斯", "reyes": "雷耶斯", "cruz": "克鲁斯",
    "ruiz": "鲁伊斯", "alvarez": "阿尔瓦雷斯", "fernandez": "费尔南德斯", "jimenez": "希门尼斯",
    "moreno": "莫雷诺", "romero": "罗梅罗", "alonso": "阿隆索", "navarro": "纳瓦罗", "castro": "卡斯特罗",
    "vargas": "巴尔加斯", "suarez": "苏亚雷斯", "blanco": "布兰科", "molina": "莫利纳", "delgado": "德尔加多",
    "muller": "穆勒", "schmidt": "施密特", "schneider": "施耐德", "fischer": "菲舍尔", "weber": "韦伯",
    "meyer": "迈尔", "wagner": "瓦格纳", "becker": "贝克尔", "schulz": "舒尔茨", "hoffmann": "霍夫曼",
    "koch": "科赫", "bauer": "鲍尔", "richter": "里希特", "klein": "克莱因", "wolf": "沃尔夫",
    "schroder": "施罗德", "neumann": "诺伊曼", "schwarz": "施瓦茨", "zimmermann": "齐默尔曼",
    "braun": "布劳恩", "hofmann": "霍夫曼", "hartmann": "哈特曼", "lange": "兰格", "schmitt": "施密特",
    "werner": "维尔纳", "krause": "克劳泽", "meier": "迈尔", "lehmann": "莱曼", "kaiser": "凯泽",
    "smith": "史密斯", "jones": "琼斯", "williams": "威廉姆斯", "taylor": "泰勒", "brown": "布朗",
    "davies": "戴维斯", "evans": "埃文斯", "wilson": "威尔逊", "thomas": "托马斯", "roberts": "罗伯茨",
    "johnson": "约翰逊", "lewis": "刘易斯", "walker": "沃克", "robinson": "罗宾逊", "wood": "伍德",
    "thompson": "汤普森", "white": "怀特", "watson": "沃森", "jackson": "杰克逊", "wright": "赖特",
    "green": "格林", "harris": "哈里斯", "cooper": "库珀", "king": "金", "lee": "李", "martin": "马丁",
    "clarke": "克拉克", "james": "詹姆斯", "morgan": "摩根", "hughes": "休斯", "edwards": "爱德华兹",
    "hill": "希尔", "moore": "摩尔", "clark": "克拉克", "harrison": "哈里森", "scott": "斯科特",
    "young": "扬", "morris": "莫里斯", "hall": "霍尔", "ward": "沃德", "turner": "特纳", "carter": "卡特",
    "phillips": "菲利普斯", "mitchell": "米切尔", "patel": "帕特尔", "adams": "亚当斯", "campbell": "坎贝尔",
    "anderson": "安德森", "allen": "艾伦", "cook": "库克", "bailey": "贝利", "parker": "帕克",
    "miller": "米勒", "davis": "戴维斯", "murphy": "墨菲", "price": "普莱斯", "bell": "贝尔",
    "baker": "贝克", "griffiths": "格里菲思", "kelly": "凯利", "simpson": "辛普森", "marshall": "马歇尔",
    "collins": "科林斯", "bennett": "本内特", "cox": "考克斯", "richardson": "理查森", "fox": "福克斯",
    "gray": "格雷", "rose": "罗斯", "chapman": "查普曼", "hunt": "亨特", "robertson": "罗伯逊",
    "shaw": "肖", "reynolds": "雷诺兹", "lloyd": "劳埃德", "ellis": "埃利斯", "richards": "理查兹",
    "russell": "拉塞尔", "wilkinson": "威尔金森", "khan": "汗", "graham": "格雷厄姆", "stewart": "斯图尔特",
    "reid": "里德", "murray": "默里", "powell": "鲍威尔", "palmer": "帕尔默", "holmes": "霍姆斯",
    "rogers": "罗杰斯", "stevens": "史蒂文斯", "walsh": "沃尔什", "hunter": "亨特", "thomson": "汤姆森",
    "rossi": "罗西", "russo": "鲁索", "ferrari": "费拉里", "esposito": "埃斯波西托", "bianchi": "比安奇",
    "romano": "罗马诺", "colombo": "科隆博", "ricci": "里奇", "marino": "马里诺", "greco": "格雷科",
    "bruno": "布鲁诺", "gallo": "加洛", "conti": "孔蒂", "costa": "科斯塔", "mancini": "曼奇尼",
    "lombardi": "隆巴尔迪", "moretti": "莫雷蒂", "barbieri": "巴尔别里", "fontana": "丰塔纳",
    "santoro": "桑托罗", "mariani": "马里亚尼", "rinaldi": "里纳尔迪", "caruso": "卡鲁索", "ferrara": "费拉拉",
    "bernard": "贝尔纳", "dubois": "杜布瓦", "robert": "罗贝尔", "richard": "里夏尔", "petit": "佩蒂特",
    "durand": "杜兰德", "leroy": "勒鲁瓦", "moreau": "莫罗", "simon": "西蒙", "laurent": "洛朗",
    "lefebvre": "勒费夫尔", "michel": "米歇尔", "david": "大卫", "bertrand": "贝特朗", "roux": "鲁",
    "vincent": "文森特", "fournier": "富尼耶", "morel": "莫雷尔", "girard": "吉拉尔", "andre": "安德烈",
    "mercier": "梅尔西耶", "dupont": "杜邦", "lambert": "兰伯特", "bonnet": "博内", "francois": "弗朗索瓦",
    "traore": "特劳雷", "diallo": "迪亚洛", "camara": "卡马拉", "keita": "凯塔", "kone": "科内",
    "coulibaly": "库利巴利", "diarra": "迪亚拉", "toure": "图雷", "cisse": "西塞", "sissoko": "西索科",
    "sylla": "西拉", "mendy": "门迪", "sarr": "萨尔", "diop": "迪奥普", "ndiaye": "恩迪亚耶",
    "bamba": "班巴", "fofana": "福法纳", "sangare": "桑加雷", "kante": "坎特", "dembele": "登贝莱",
    "kamara": "卡马拉", "bakayoko": "巴卡约科", "soumare": "苏马雷", "niang": "尼昂", "gomes": "戈麦斯",
    "ferreira": "费雷拉", "almeida": "阿尔梅达", "ribeiro": "里贝罗", "carvalho": "卡瓦略", "teixeira": "特谢拉",
    "mendes": "门德斯", "nunes": "努内斯", "soares": "索亚雷斯", "vieira": "维埃拉", "monteiro": "蒙泰罗",
    "cardoso": "卡多索", "rocha": "罗查", "neves": "内维斯", "coelho": "科埃略", "pinto": "平托",
    "lopes": "洛佩斯", "sousa": "索萨", "marques": "马克斯", "machado": "马查多", "barbosa": "巴博萨",
    "lima": "利马", "araujo": "阿劳霍", "fernandes": "费尔南德斯", "dias": "迪亚斯", "neto": "内托",
    "junior": "儒尼奥尔", "filho": "菲略", "lucas": "卢卡斯", "gabriel": "加布里埃尔", "matheus": "马特乌斯",
    "pedro": "佩德罗", "rafael": "拉斐尔", "felipe": "费利佩", "bruno": "布鲁诺", "diego": "迭戈",
    "carlos": "卡洛斯", "daniel": "丹尼尔", "marco": "马尔科", "matteo": "马特奥", "lorenzo": "洛伦佐",
    "andrea": "安德烈亚", "luca": "卢卡", "davide": "达维德", "simone": "西蒙尼", "federico": "费德里科",
    "alessandro": "亚历山德罗", "francesco": "弗朗切斯科", "nicolo": "尼科洛", "antonio": "安东尼奥",
    "alex": "亚历克斯", "alexander": "亚历山大", "max": "马克斯", "maximilian": "马克西米利安",
    "lukas": "卢卡斯", "jonas": "乔纳斯", "leon": "莱昂", "julian": "尤利安", "florian": "弗洛里安",
    "tim": "蒂姆", "tom": "汤姆", "ben": "本", "sam": "萨姆", "jack": "杰克", "harry": "哈里",
    "charlie": "查理", "george": "乔治", "oliver": "奥利弗", "josh": "乔什", "joshua": "约书亚",
    "ryan": "瑞安", "luke": "卢克", "adam": "亚当", "joe": "乔", "joseph": "约瑟夫", "matt": "马特",
    "matthew": "马修", "chris": "克里斯", "christian": "克里斯蒂安", "michael": "迈克尔", "kevin": "凯文",
    "patrick": "帕特里克", "nicolas": "尼古拉斯", "hugo": "雨果", "theo": "特奥", "enzo": "恩佐",
    "leo": "莱奥", "louis": "路易斯", "paul": "保罗", "pierre": "皮埃尔", "jean": "让", "antoine": "安托万",
    "jorge": "豪尔赫", "juan": "胡安", "jose": "何塞", "luis": "路易斯", "javier": "哈维尔",
    "sergio": "塞尔吉奥", "pablo": "巴勃罗", "alejandro": "亚历杭德罗", "adrian": "阿德里安",
    "alvaro": "阿尔瓦罗", "ivan": "伊万", "ruben": "鲁本", "oscar": "奥斯卡", "victor": "维克托",
    "manuel": "曼努埃尔", "miguel": "米格尔", "angel": "安赫尔", "raul": "劳尔", "marcos": "马科斯",
    "mateo": "马特奥", "santiago": "圣地亚哥", "nicolas": "尼古拉斯", "martin": "马丁", "emiliano": "埃米利亚诺",
    "rodrigo": "罗德里戈", "tiago": "蒂亚戈", "thiago": "蒂亚戈", "diogo": "迪奥戈", "joao": "若昂",
    "goncalo": "贡萨洛", "nuno": "努诺", "rui": "鲁伊", "andre": "安德烈", "miguel": "米格尔",
    "ibrahim": "易卜拉欣", "mohamed": "穆罕默德", "mohammed": "穆罕默德", "ahmed": "艾哈迈德",
    "youssef": "优素福", "ali": "阿里", "omar": "奥马尔", "amine": "阿明", "ismail": "伊斯梅尔",
    "marko": "马尔科", "nikola": "尼古拉", "stefan": "斯特凡", "filip": "菲利普", "luka": "卢卡",
    "jakub": "雅各布", "jan": "扬", "tomas": "托马斯", "marek": "马雷克", "petr": "彼得",
    "erik": "埃里克", "emil": "埃米尔", "viktor": "维克托", "magnus": "马格努斯", "kasper": "卡斯珀",
    "fc": "", "cf": "", "sc": "", "ac": "AC", "as": "", "rc": "", "ud": "", "cd": "", "sd": "",
    "sv": "", "vfb": "", "vfl": "", "tsg": "", "fsv": "", "united": "联", "city": "城",
    "sporting": "体育", "athletic": "竞技", "atletico": "竞技", "real": "皇家", "club": "",
    "de": "", "da": "", "do": "", "dos": "", "das": "", "van": "范", "von": "冯", "el": "埃尔", "al": "阿尔",
}

# Compact Latin syllable -> Mandarin phonetic transliteration table (Xinhua standard inspired)
SYL_MAP = {
    "ba": "巴", "be": "贝", "bi": "比", "bo": "博", "bu": "布",
    "ca": "卡", "ce": "塞", "ci": "西", "co": "科", "cu": "库",
    "cha": "查", "che": "切", "chi": "奇", "cho": "乔", "chu": "丘",
    "da": "达", "de": "德", "di": "迪", "do": "多", "du": "杜",
    "fa": "法", "fe": "费", "fi": "菲", "fo": "福", "fu": "富",
    "ga": "加", "ge": "格", "gi": "吉", "go": "戈", "gu": "古",
    "ha": "哈", "he": "赫", "hi": "希", "ho": "霍", "hu": "胡",
    "ja": "雅", "je": "杰", "ji": "吉", "jo": "乔", "ju": "朱",
    "ka": "卡", "ke": "克", "ki": "基", "ko": "科", "ku": "库",
    "la": "拉", "le": "莱", "li": "利", "lo": "洛", "lu": "卢",
    "ma": "马", "me": "梅", "mi": "米", "mo": "莫", "mu": "穆",
    "na": "纳", "ne": "内", "ni": "尼", "no": "诺", "nu": "努",
    "pa": "帕", "pe": "佩", "pi": "皮", "po": "波", "pu": "普",
    "qa": "卡", "qe": "克", "qi": "齐", "qo": "科", "qu": "库",
    "ra": "拉", "re": "雷", "ri": "里", "ro": "罗", "ru": "鲁",
    "sa": "萨", "se": "塞", "si": "西", "so": "索", "su": "苏",
    "sha": "沙", "she": "谢", "shi": "希", "sho": "肖", "shu": "舒",
    "ta": "塔", "te": "特", "ti": "蒂", "to": "托", "tu": "图",
    "va": "瓦", "ve": "维", "vi": "维", "vo": "沃", "vu": "武",
    "wa": "瓦", "we": "韦", "wi": "威", "wo": "沃", "wu": "乌",
    "xa": "萨", "xe": "塞", "xi": "西", "xo": "索", "xu": "苏",
    "ya": "亚", "ye": "耶", "yi": "伊", "yo": "约", "yu": "尤",
    "za": "扎", "ze": "泽", "zi": "齐", "zo": "佐", "zu": "祖",
    "a": "阿", "e": "埃", "i": "伊", "o": "奥", "u": "乌", "y": "伊",
    "an": "安", "en": "恩", "in": "因", "on": "翁", "un": "温",
    "er": "尔", "ar": "阿尔", "or": "奥尔", "al": "阿尔", "el": "埃尔",
}
CONS_CODA = {
    "b": "布", "c": "克", "d": "德", "f": "夫", "g": "格", "h": "", "j": "奇", "k": "克",
    "l": "尔", "m": "姆", "n": "恩", "p": "普", "q": "克", "r": "尔", "s": "斯", "t": "特",
    "v": "夫", "w": "夫", "x": "克斯", "z": "兹",
}


def _strip_accents(s: str) -> str:
    return unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode("ascii")


def translit_word(word: str) -> str:
    w = _strip_accents(word).lower()
    w = re.sub(r"[^a-z]", "", w)
    if not w:
        return ""
    if w in WORD_ZH:
        return WORD_ZH[w]
    out = []
    i = 0
    n = len(w)
    vowels = set("aeiouy")
    while i < n:
        # Try 3-char onset+vowel (sha/cha)
        if i + 3 <= n and w[i : i + 3] in SYL_MAP:
            out.append(SYL_MAP[w[i : i + 3]])
            i += 3
            continue
        # Try 2-char CV or VC
        if i + 2 <= n and w[i : i + 2] in SYL_MAP:
            out.append(SYL_MAP[w[i : i + 2]])
            i += 2
            continue
        ch = w[i]
        if ch in vowels:
            out.append(SYL_MAP.get(ch, ""))
            i += 1
        else:
            # Skip duplicate consonant
            if i + 1 < n and w[i + 1] == ch:
                i += 1
                continue
            out.append(CONS_CODA.get(ch, ""))
            i += 1
    res = "".join(out)
    # Collapse accidental triple repeats or overly long endings
    return res[:6] if len(res) > 6 else res


def translit_person_name(en_name: str) -> str:
    if not en_name:
        return "未知球员"
    parts = [p for p in re.split(r"[\s\-]+", en_name.strip()) if p]
    zh_parts = []
    for p in parts:
        t = translit_word(p)
        if t:
            zh_parts.append(t)
    if not zh_parts:
        return en_name
    if len(zh_parts) == 1:
        return zh_parts[0]
    return "·".join(zh_parts[:2])


def translit_club_name(en_name: str) -> str:
    if not en_name:
        return "未知俱乐部"
    parts = [p for p in re.split(r"[\s\-/]+", en_name.strip()) if p]
    zh_parts = []
    for p in parts:
        if p.isdigit():
            continue
        t = translit_word(p)
        if t:
            zh_parts.append(t)
    return "".join(zh_parts[:3]) if zh_parts else en_name
