"""角色注册表与预设牌组（板子）。加新板子 = 在这里加一条配置。"""

# 角色元信息：阵营 / 类型 / 颜色 / 一句话说明
ROLES = {
    "seer":         {"name": "预言家",   "faction": "good", "kind": "god",      "color": "#d9a441", "desc": "每晚可以查验一名玩家的身份（狼人/好人）。"},
    "witch":        {"name": "女巫",     "faction": "good", "kind": "god",      "color": "#b78ae0", "desc": "拥有一瓶解药和一瓶毒药，各限一次，解药只能救当夜刀口。被毒死的人不能开枪。"},
    "hunter":       {"name": "猎人",     "faction": "good", "kind": "god",      "color": "#e08a3c", "desc": "死亡时可以开枪带走一名玩家；被女巫毒死不能开枪。"},
    "guard":        {"name": "守卫",     "faction": "good", "kind": "god",      "color": "#4cb3a8", "desc": "每晚守护一名玩家免遭狼刀；不能连续两晚守护同一人。盾不挡毒。"},
    "mirror_maiden":{"name": "魔镜少女", "faction": "good", "kind": "god",      "color": "#5b8def", "desc": "每晚查验一名玩家的具体身份底牌；验到觉醒隐狼时得到其模仿对象的身份。"},
    "villager":     {"name": "平民",     "faction": "good", "kind": "villager", "color": "#8fa3b8", "desc": "没有夜间技能，靠白天发言和投票找出狼人。"},
    "werewolf":     {"name": "狼人",     "faction": "wolf", "kind": "wolf",     "color": "#c2463f", "desc": "每晚与狼队友共同袭击一名玩家；白天伪装成好人发言投票。"},
    "hidden_wolf":  {"name": "觉醒隐狼", "faction": "wolf", "kind": "wolf",     "color": "#7e1f1c", "desc": "每晚可模仿一名玩家的身份并获得其技能（次夜起可用）；狼队不知道它的具体位置。"},
    "white_wolf_king":{"name": "白狼王", "faction": "wolf", "kind": "wolf",     "color": "#9b2d2d", "desc": "狼人阵营神牌；白天可自爆并带走一名玩家，无遗言。"},
}

# 预设牌组（法官可选的常用板子）
DECK_PRESETS = [
    {
        "id": "mirror_mystery",
        "name": "镜隐迷踪（12人）",
        "desc": "魔镜少女 + 觉醒隐狼，与《镜隐迷踪》视频同款板子",
        "roles": [
            {"role": "mirror_maiden", "n": 1},
            {"role": "witch", "n": 1},
            {"role": "hunter", "n": 1},
            {"role": "guard", "n": 1},
            {"role": "villager", "n": 4},
            {"role": "werewolf", "n": 3},
            {"role": "hidden_wolf", "n": 1},
        ],
    },
    {
        "id": "standard12",
        "name": "标准12人·预女猎守",
        "desc": "预言家/女巫/猎人/守卫 + 4民 + 4狼，最经典板子",
        "roles": [
            {"role": "seer", "n": 1},
            {"role": "witch", "n": 1},
            {"role": "hunter", "n": 1},
            {"role": "guard", "n": 1},
            {"role": "villager", "n": 4},
            {"role": "werewolf", "n": 4},
        ],
    },
    {
        "id": "wolfking12",
        "name": "12人·白狼王守卫",
        "desc": "预女猎守 + 白狼王，自爆带人板子",
        "roles": [
            {"role": "seer", "n": 1},
            {"role": "witch", "n": 1},
            {"role": "hunter", "n": 1},
            {"role": "guard", "n": 1},
            {"role": "villager", "n": 4},
            {"role": "werewolf", "n": 3},
            {"role": "white_wolf_king", "n": 1},
        ],
    },
    {
        "id": "standard9",
        "name": "标准9人·新手局",
        "desc": "预女猎 + 3民 + 3狼，适合入门",
        "roles": [
            {"role": "seer", "n": 1},
            {"role": "witch", "n": 1},
            {"role": "hunter", "n": 1},
            {"role": "villager", "n": 3},
            {"role": "werewolf", "n": 3},
        ],
    },
]


def build_deck(deck_id: str):
    """展开牌组为有序角色列表（发牌前洗牌由法官手动拖动 / 随机发牌）。"""
    for preset in DECK_PRESETS:
        if preset["id"] == deck_id:
            cards = []
            for item in preset["roles"]:
                cards.extend([item["role"]] * item["n"])
            return cards
    raise KeyError(f"未找到牌组: {deck_id}")


def deck_meta(deck_id: str):
    for preset in DECK_PRESETS:
        if preset["id"] == deck_id:
            return preset
    return None
