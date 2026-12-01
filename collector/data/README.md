# collector/data

`pois` job(`jobs/pois.py`)과 `redevelopment` job(`jobs/redevelopment.py`)이 읽는 수동 갱신 CSV. 원본 파일은 커밋하지 않는다.

| 파일 | 데이터 | 기관 | 행 수 | 데이터 기준일 | 받은 날 |
|------|--------|------|-------|---------------|---------|
| subway_stations.csv | 도시철도역사정보 표준데이터 전체 기관판 `전체_도시철도역사정보_20260630.xlsx` (철도산업정보센터 data.kric.go.kr 파일데이터 id=32, data.go.kr 15093755 "국가철도공단_도시광역철도_역사정보"가 같은 파일을 가리킴) | 국가철도공단 | 776 | 행마다 다름 2022-04-30 ~ 2026-06-18(최댓값 2026-06-18, 유효 기준일만 계산) | 2026-11-12 |
| seoul_redevelopment.csv | 서울시 정비사업 추진현황 `★(26년 6월기준) 서울시 정비사업 추진현황.xlsx` (서울 열린데이터광장 OA-22856, 파일 수정일 2026-09-10) | 서울특별시 주택실 | 496 | 2026-06-30 | 2026-11-13 |
| schools.csv | 전국초중등학교위치표준데이터 (data.go.kr 15021148) | 한국교육시설안전원 | 4,439 | 2026-10-01 | 2026-11-12 |

- 원본: 역은 철도산업정보센터(data.kric.go.kr) 파일데이터 `전체_도시철도역사정보_20260630.xlsx`(수정일 2026-07-06, 1,099행)를 받아 추렸다(`/rips/dataset/download.file?type=filedata&id=32&operation=1`, 로그인 불필요, data.go.kr 15093755 "바로가기"가 가리키는 파일). 학교는 OpenAPI 없이 표준데이터 페이지의 파일 다운로드(`/download/columList.json`, `/download/standard.json`, 로그인 불필요)로 받은 전체 레코드(12,004행)다. 15013205의 standard.json 합본(898행, 2020~2021 기준)은 더 오래되어 쓰지 않는다.
- 이용허락범위: 역(data.go.kr 15093755) 페이지 표기 "이용허락범위 제한 없음". 학교 데이터는 페이지에 범위 문구가 없고 포털 정책 링크만 있다(공공데이터포털 이용정책 따름).
- 추린 규칙
  - 역: 역사도로명주소가 서울·경기·인천으로 시작하는 행(777행)에서 노선명·역사명이 같은 완전 중복 1행(경인선 주안역)을 최신 기준일로 합친 776행. 환승역은 노선마다 한 행이다. 원본 역번호는 노선 간 겹치므로 `station_id = "<노선명>:<역사명>"`(유일)로 만들었다. 기준일이 비었거나 잘못된 13행은 CSV의 `data_date`를 비워 두고, job(`station_rows`)이 파일 안 최신 유효 기준일로 채운다. 이름·노선 표기 정규화(역 접미사 제거, `서울`→`서울역`, 9·7·8호선·인천1·2호선 통일, 운영기관의 `서울특별시 ` 접두사 제거)도 CSV가 아니라 job에서 한다.
  - 노선별 행 수: 1호선 10, 2호선 50, 3호선 34, 4호선 26, 5호선 56, 6호선 39, 7호선 43+11(도시철도 7호선), 8호선 19+2, 9호선 25+13(원본 노선명이 둘로 갈림), 신분당선 16, 인천지하철 1호선 33, 2호선 27, 인천국제공항선(공항철도) 14, 분당선 36, 경의중앙선 51, 수인선 26, 서해선 21, 경부선 34, 경원선 35, 경인선 20. GTX-A는 원본에 없다. 원본 노선명은 CSV에 그대로 있고 job이 적재할 때 통일한다.
  - 학교: 소재지 지번주소(없으면 도로명주소)가 서울·경기·인천이고 학교급구분이 초등학교·중학교·고등학교인 행. `level`은 원본 값 그대로, 운영상태 값은 전부 `운영`(job은 `운영`이 아니면 버린다).
- 알려진 한계: GTX-A 없음. 서울·경기·인천 주소가 아닌 구간(예: 경춘선 강원 구간)은 제외했다.
- 갱신: 파일을 새로 받아 위 규칙으로 CSV를 다시 만들고 `uv run python main.py pois`를 돌린다(역 연 1회, 학교 필요할 때). CSV에서 빠진 행은 DB에서 지워진다.

## seoul_redevelopment.csv (정비사업)

- 원본: 데이터셋 페이지(https://data.seoul.go.kr/dataList/OA-22856/F/1/datasetView.do)의 파일 목록 `downloadFile('2')`. `https://datafile.seoul.go.kr/bigfile/iot/inf/nio_download.do?&useCache=false`에 `infId=OA-22856&seqNo=&seq=2&infSeq=2`를 POST하고 Referer를 데이터셋 페이지로 둔다(로그인 불필요, Referer가 없으면 "잘못된 접근" HTML이 온다). 시트 1개, 머리글 4행, CODE가 정수인 데이터 행 496개.
- 이용허락범위: 페이지 표기 "이용허락범위 제한 없음", 저작권자 서울특별시, 제3저작권자 없음. 갱신주기 분기.
- 추린 규칙: 원본 열(0부터) 0 CODE→`code`, 2 자치구→`gu`, 3 구역명→`zone_name`, 4 위치1(지번)→`jibun_address`, 5 위치2(도로명)→`road_address`, 8 사업유형→`project_type`, 9 사업추진단계→`stage`, 단계 일자 11·12 구역지정(최초·변경최종)→`d_zone`·`d_zone_last`, 13 추진위원회→`d_committee`, 14 조합설립인가→`d_union`, 15 건축심의→`d_review`, 16·17 사업시행인가→`d_permit`·`d_permit_last`, 18·19 관리처분계획인가→`d_mgmt`·`d_mgmt_last`, 22 착공→`d_start`. 날짜는 `YYYY-MM-DD`, 0과 빈 칸은 빈 문자열. 값 정규화(단계 이름, 사업 유형, 지번·법정동 변환)는 CSV가 아니라 job에서 한다.
- job 규칙: 단계 7개(구역지정·추진위·조합설립·건축심의·사업시행·관리처분·착공)를 DB 값으로 바꾸고, 그 단계의 변경(최종) 일자(없으면 최초)를 `stage_date`로 쓴다. 위치1에서 그 행의 자치구 접두사, `번지`·`일대`·`일원`·`외N` 꼬리, 쉼표 뒤 지번을 떼고, 행정동 표기(`중곡4동`, `망우본동`, `목2동`)는 법정동 이름으로 바꿔 `regions`에서 법정동 코드를 찾는다. (법정동 코드, 지번)이 `complexes` 한 곳과 정확히 같으면 `complex_id`를 넣는다(`match_method = 'jibun'`).
- 알려진 한계: 법정동으로 바꾸지 못하는 7곳(관악구 행정동 `보라매동`·`조원동`·`미성동`, `서소문`·`가리봉`처럼 동이 빠진 표기, `청구동`, `한강로160일대`)은 `region_code`가 비어 단지·같은 동 집계에 쓰이지 않는다. 철거되어 건축물대장 단지가 없는 착공 단계 구역은 매칭되지 않는다. 경기·인천 자료는 없다.
- 갱신: 새 분기 파일을 받아 위 규칙으로 CSV를 다시 만들고 `jobs/redevelopment.py`의 `AS_OF`를 파일 기준일로 고친 뒤 `uv run python main.py redevelopment`(또는 Actions `run_redevelopment`)를 돌린다. CSV에서 빠진 구역은 DB에서 지워진다.

## parks.csv (도시공원)

- 원본: 전국도시공원정보표준데이터 OpenAPI(data.go.kr 15012890, `api.data.go.kr/openapi/tn_pubr_public_cty_park_info_api`, type=json). 2026-11-24에 전국 18,376건을 받아 만들었다. 포털 CSV 파일은 CP949라 그대로 열면 한글이 깨진다.
- 추린 규칙: `lnmadr`(지번주소, 없으면 `rdnmadr`)가 서울특별시·경기도·인천광역시로 시작하는 행만(7,318건). 같은 관리번호가 여러 번 나오면 첫 행만 남긴다(99행 제외 → 7,219건). 열 매핑: `park_id`=manageNo, `name`=parkNm, `kind`=parkSe, `lat`=latitude, `lon`=longitude, `area_m2`=parkAr(㎡), `address`=지번 또는 도로명주소, `data_date`=행별 referenceDate. 좌표 범위 밖 행은 job(`jobs/parks.py`)이 버린다.
- 용량: 7,219행, CSV 약 0.9MB. DB에는 이름·좌표·종류·면적만 들어가 약 2MB 이하로 예상(적재 후 실측해 이 줄을 고친다).
- 갱신: CSV를 만든 뒤 `uv run python main.py parks`(또는 Actions `run_parks`). CSV에서 빠진 공원은 DB에서 지워진다.

## shops job (상가 수, CSV 없음)

- `jobs/shops.py`는 소상공인 상가(상권)정보 API(data.go.kr 15012005)의 행정동 단위 상가업소 조회(`storeListInDong`, PublicDataReader `SmallShop` `"행정동상가"`, `divId=signguCd`)로 시군구 상가 좌표를 받아 단지별 반경 500m 상가 수만 `complexes.shop_count_500m`에 저장한다. 상가 행은 저장하지 않는다.
- 필요한 것: data.go.kr에서 15012005 활용신청(현재 키로 403), 단지 좌표(`geocode` 먼저).
- 알려진 한계: 업종 코드표를 확인하지 못해 업종을 거르지 않는다. 그 시군구 상가만 받으므로 경계 근처 단지는 적게 나온다. API가 한 번에 1,000건까지만 주므로 페이지를 나눠 받는다(2026-11-24 실측: 강남구 66,722건). 300페이지를 넘으면 비정상으로 보고 실패시킨다.
- 실행: `SHOPS_SGG=11680 uv run python main.py shops`(비우면 수도권 전체) 또는 Actions `run_shops`. 일부 시군구가 실패하면 기준일(`complexes:shops`)을 올리지 않는다.

## bus_stops_capital.csv (버스 정류장)

- 원본: data.go.kr 15067528 "국토교통부_전국 버스정류장 위치정보" CSV(CP949, 위도·경도 WGS84, 연 1회 갱신). 원본은 커밋하지 않는다(22MB, `bus_stops_national_raw.csv`로 두면 git이 무시한다).
- 추린 규칙: `도시명`이 서울·인천·경기로 시작하는 행의 `경도,위도`만 소수 6자리로 남기고 같은 좌표는 하나만 둔다. 열 이름 `lon,lat`(UTF-8). 정류장 이름·ID는 저장하지 않는다.
- 받은 날·행 수: 원본 정보수집일 2026-11-09, 227,102행 → 서울·인천·경기 65,262개 → 같은 좌표를 합쳐 65,250개(1.4MB). 2026-12-01 만듦.
- 다시 만들기: 원본을 `collector/data/bus_stops_national_raw.csv`로 두고 `jobs/bus_stops.load_points`로 읽어(원본 형식도 읽는다) 같은 좌표를 합쳐 `lon,lat`로 쓴다.
- job: 단지별 반경 500m 정류장 수만 `complexes.bus_stop_count_500m`에 넣는다(`shops.count_within` 재사용). `BUS_STOPS_SGG`로 시군구를 좁힐 수 있다. 갱신: `uv run python main.py bus_stops`.
