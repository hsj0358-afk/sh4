"""팀 이름 정규화.

데이터 출처마다 팀 이름이 다르다(openfootball: "Manchester United FC",
football-data.co.uk: "Man United", 베트맨: "맨체스U"). 모든 이름을 하나의
표준 이름(영문 약칭)으로 바꾼 뒤 모델에 넣는다.
"""
from __future__ import annotations

import re

# 빅6 표준 이름
BIG6 = ("Liverpool", "Man United", "Man City", "Arsenal", "Chelsea", "Tottenham")

BIG6_KO = {
    "Liverpool": "리버풀",
    "Man United": "맨유",
    "Man City": "맨시티",
    "Arsenal": "아스날",
    "Chelsea": "첼시",
    "Tottenham": "토트넘",
}

# 표준 이름 -> 별칭들 (소문자·공백 정리 후 비교한다)
_ALIASES: dict[str, list[str]] = {
    "Liverpool": ["liverpool", "리버풀"],
    "Man United": ["manchester united", "man utd", "man united", "manchester utd",
                   "맨유", "맨체스u", "맨체스터u", "맨체스터유", "맨체스터 유나이티드", "맨체스터유나이티드"],
    "Man City": ["manchester city", "man city", "맨시티", "맨체스c", "맨체스터c", "맨체스터시티", "맨체스터 시티"],
    "Arsenal": ["arsenal", "아스날", "아스널"],
    "Chelsea": ["chelsea", "첼시"],
    "Tottenham": ["tottenham hotspur", "tottenham", "spurs", "토트넘", "토트넘h", "토트넘홋스퍼"],
    "Aston Villa": ["aston villa", "애스턴빌", "애스턴빌라", "아스톤빌라"],
    "Newcastle": ["newcastle united", "newcastle", "뉴캐슬", "뉴캐슬u"],
    "Brighton": ["brighton & hove albion", "brighton and hove albion", "brighton", "브라이턴", "브라이튼"],
    "West Ham": ["west ham united", "west ham", "웨스트햄"],
    "Everton": ["everton", "에버턴", "에버튼"],
    "Fulham": ["fulham", "풀럼"],
    "Brentford": ["brentford", "브렌트퍼", "브렌트포드", "브렌트퍼드"],
    "Crystal Palace": ["crystal palace", "크리스탈", "크리스털", "크리스탈팰리스", "크리스털팰리스"],
    "Nott'm Forest": ["nottingham forest", "nott'm forest", "nottm forest", "노팅엄포", "노팅엄", "노팅엄포레스트"],
    "Bournemouth": ["afc bournemouth", "bournemouth", "본머스"],
    "Wolves": ["wolverhampton wanderers", "wolverhampton", "wolves", "울버햄프", "울버햄튼", "울버햄프턴"],
    "Leeds": ["leeds united", "leeds", "리즈", "리즈u", "리즈유나이티드"],
    "Sunderland": ["sunderland", "선덜랜드"],
    "Burnley": ["burnley", "번리"],
    "Leicester": ["leicester city", "leicester", "레스터", "레스터c", "레스터시티"],
    "Southampton": ["southampton", "사우샘프", "사우샘프턴", "사우스햄튼"],
    "Ipswich": ["ipswich town", "ipswich", "입스위치"],
    "Luton": ["luton town", "luton", "루턴", "루턴타운"],
    "Sheffield United": ["sheffield united", "sheffield utd", "셰필드u", "셰필드"],
    "Hull": ["hull city", "hull", "헐시티", "헐"],
    "Coventry": ["coventry city", "coventry", "코번트리", "코벤트리"],
    "Middlesbrough": ["middlesbrough", "미들즈브러", "미들스브로"],
    "Watford": ["watford", "왓포드", "왓퍼드"],
    "Norwich": ["norwich city", "norwich", "노리치"],
    "West Brom": ["west bromwich albion", "west brom", "웨스트브롬"],
    "Swansea": ["swansea city", "swansea", "스완지"],
    "Stoke": ["stoke city", "stoke", "스토크"],
    "Cardiff": ["cardiff city", "cardiff", "카디프"],
    "Huddersfield": ["huddersfield town", "huddersfield", "허더즈필드"],
}

_LOOKUP: dict[str, str] = {}
for _canon, _names in _ALIASES.items():
    for _n in _names + [_canon.lower()]:
        _LOOKUP[_n] = _canon


def _clean(name: str) -> str:
    s = name.strip().lower()
    s = re.sub(r"\s+(fc|afc)$", "", s)
    s = re.sub(r"^(afc|fc)\s+", "", s)
    s = re.sub(r"\s+", " ", s)
    return s


def normalize(name: str) -> str:
    """어떤 표기든 표준 이름으로 바꾼다. 모르는 이름은 정리만 해서 돌려준다."""
    s = _clean(name)
    if s in _LOOKUP:
        return _LOOKUP[s]
    nospace = s.replace(" ", "")
    if nospace in _LOOKUP:
        return _LOOKUP[nospace]
    # 모르는 팀: 첫 글자 대문자 형태로 (모델에서는 그대로 하나의 팀으로 취급)
    return name.strip().removesuffix(" FC").removesuffix(" AFC").strip()


def is_big6(name: str) -> bool:
    return normalize(name) in BIG6


def label(name: str) -> str:
    """출력용: 빅6는 한글 이름을 함께 붙인다."""
    c = normalize(name)
    return f"{BIG6_KO[c]}({c})" if c in BIG6_KO else c


def team_aliases() -> dict[str, str]:
    """앱의 배당 붙여넣기용: 공백 없앤 소문자 별칭 -> 표준 이름."""
    out = {}
    for std, names in _ALIASES.items():
        for n in names + [std.lower()]:
            out[re.sub(r"\s+", "", n.lower())] = std
    return out


# 앱 표시용 한글 이름: 빅6 는 BIG6_KO, 나머지는 별칭 중 첫 한글 이름
TEAM_KO = {std: BIG6_KO.get(std) or next((n for n in names if re.search(r"[가-힣]", n)), std)
           for std, names in _ALIASES.items()}
