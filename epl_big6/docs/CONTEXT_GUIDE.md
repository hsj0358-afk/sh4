# 경기 외 정보 수집 가이드 (클로드·사용자용)

빅6 경기는 웹에 전문가 예측·팀 소식·팬 여론이 많다. 이 정보를 `context/manual_YYYY-MM-DD.json`
에 **출처와 함께 구조화**해 넣으면 `predict` 가 작게 반영하고, 반영 전/후 확률을 예측 기록에 남긴다.
효과는 `review` 의 "반영 전 → 반영 후" 줄로 판단한다 (과거 기사 보관본이 없어 백테스트 불가).

## 매 회차 순서

```bash
python -m big6 update                       # 결과·배당
python -m big6 context --fpl                # FPL 공식 부상·징계 (자동)
python -m big6 context                      # 수동 양식 context/manual_오늘.json 생성
#   → 클로드에게 "이번 회차 빅6 경기 전문가 예측·팀 소식 모아서 context 채워줘"
python -m big6 predict                      # 반영 전/후 확률 함께 출력, 기록 저장
# 경기 후
python -m big6 update && python -m big6 review
```

## 항목 종류 (`type`)

| type | 필드 | 의미 |
|---|---|---|
| `injury` / `suspension` / `rotation` | `side`(home/away), `impact`(-3~0), `area`(att/def/빈칸) | 결장. 핵심 선수 1명 확실 결장 ≈ -1~-1.5, 주전급 -0.5, 로테이션 의심 -0.3 |
| `expert_pick` | `pick`(H/D/A) | 매체·전문가·예측 모델의 승무패 픽. **한 매체 한 표** |
| `fan_sentiment` | `side` 없음, `impact`(-1~+1, 홈 유리 +) | 팬 커뮤니티 분위기. 기본 가중치 0 (기록만) |
| `other` | `note` | 감독 교체, 일정 과밀(유럽대항전 직후) 등 메모 |

모든 항목에 `source`(URL) 필수. 없으면 프로그램이 거부한다.

## 클로드가 수집할 때 규칙

1. **경기 날짜를 확인**한다. 같은 대진의 지난 시즌 기사를 섞지 않는다 (URL·제목의 날짜 확인).
2. 원문을 읽지 못하고 검색 요약만 봤으면 `collected_by` 나 `note` 에 그렇게 적는다.
3. FPL 에 이미 있는 부상은 다시 넣지 않는다 (중복 반영).
4. 같은 매체의 여러 기사(예: 프리뷰 + 베팅팁)는 한 표로 친다.
5. 팬 여론은 레딧·팬 사이트 등 **여러 곳의 분위기**를 하나의 값으로 요약한다. 한 글로 정하지 않는다.
6. 배당에는 이미 알려진 부상·여론이 상당 부분 들어 있다. 그래서 반영 가중치는 작게 두고,
   `review` 에서 30경기 이상 쌓인 뒤에만 `config.json` 의 `goal_per_point`·`w_expert`·`w_fan` 을 조정한다.
