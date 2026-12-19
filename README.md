# ⚡ 퀵생활도구 (quick-life-tools)

로그인도, 설치도 없이 **3초 만에 끝내는 생활 유틸 7종**.
휴대폰 브라우저에서 한 손으로 쓰도록 만든 모바일 우선 정적 웹앱입니다.

- 🔗 저장소: <https://github.com/Kinam80/quick-life-tools>
- 🧱 스택: Vite 7 · React 19 · TypeScript · React Router 7 · Vitest + Testing Library(jsdom)
- 💸 유료 API 0개: 모든 계산은 브라우저에서, 환율만 무료 공개 API + 캐시 사용

## 7가지 도구

| 도구 | 경로 | 하는 일 |
| --- | --- | --- |
| 🧮 간단 계산기 | `#/calculator` | 사칙연산(더하기·빼기·곱하기·나누기), 소수점·부호·퍼센트, 키보드 입력, 0으로 나누기 안내 |
| 💵 환율·해외직구 감각 계산기 | `#/currency` | 18개 통화를 아무 조합으로나(KRW↔외화, 외화↔외화) 실시간 환율로 변환, 환율 직접 입력·되돌리기, 미국 $200 / 기타 $150 면세 한도 경고, 무료 환율 캐시·오프라인 fallback |
| 📐 생활 단위 변환기 | `#/unit` | 평↔㎡, 인치↔cm, 피트·마일↔m·km, 온스·파운드↔g·kg, 화씨↔섭씨 양방향 변환 + 생활 프리셋 |
| 🧾 모임 정산·더치페이 & 퍼센트 | `#/calc` | N빵 1인당 금액·나머지(10/100/1,000원 올림·버림), 카톡 정산 문구 복사, 퍼센트 3종 |
| 🔢 글자 수·바이트 세기 | `#/text-count` | 공백 포함/제외, UTF-8·EUC-KR 바이트, 줄·문단·단어 수 실시간 |
| 🎲 랜덤 뽑기·순서 정하기 | `#/random` | 메뉴/당첨자 뽑기(룰렛 애니메이션, 이전 당첨자 제외), 참가자 순서 섞기 |
| ✨ 이름·닉네임·팀명 조합기 | `#/naming` | 용도·분위기·글자 수·키워드로 후보 10개, 즐겨찾기(localStorage), 원클릭 복사 |

## 화면 구성

- **상단 네비게이션**: 홈(도구) · 사이트 소개 · 문의 · 개인정보 — 모든 화면 공통
- **메인 허브(`#/`)**: 즉시 검색, 최근 사용 도구 3개, **목적별 분류**(금융·계산 / 변환·텍스트 / 결정·재미), 도구별 한 줄 설명, **활용 팁 4가지**, **자주 묻는 질문(FAQ)**
- **도구 화면**: 입력 → 결과 카드 → 다음 도구 추천 → **안내 블록**
  - '이 기능은 무엇인가요?'
  - '어떻게 이용하나요?' (입력 예시 포함)
  - '계산/변환 기준 및 주의사항'
- **하단 푸터**: 사이트 소개·문의·개인정보처리방침 링크와 데이터 처리 요약

## 안내 페이지

| 페이지 | 경로 | 내용 |
| --- | --- | --- |
| 사이트 소개 | `#/about` | 사이트 목적, 7개 도구 목록, 운영 원칙(가입 없음·브라우저 계산·광고 정책), 운영 방식 |
| 개인정보처리방침 | `#/privacy` | 수집 항목 없음, localStorage 키 4종 안내, 환율 API·방문 카운터·GA4·호스팅·Google AdSense 쿠키, 삭제 방법, 시행일 |
| 문의 안내 | `#/contact` | 문의 이메일(`hancum2@gmail.com`)과 공개 이슈 게시판, 함께 적어 주면 좋은 정보, 답변 안내, 민감정보 주의 |
| 이용 통계 | `#/stats` | 실제 누적 방문 수(공개 카운터), 이 브라우저의 이용 기록·삭제 버튼, GA4 연결 상태와 켜는 방법 |

> 허위 정보 금지: 사업자등록번호·주소를 지어내지 않았습니다. 문의 이메일은 운영자 주소
> `hancum2@gmail.com`을 쓰고, 공개 저장소 이슈 창구도 함께 안내합니다. 방문 통계 화면은
> 집계 서버 응답이 없으면 숫자를 표시하지 않습니다(추정치·예시값으로 채우지 않음).

## 빠르게 실행하기

Node.js 20+ 가 필요합니다. (개발 환경에서는 Node 22로 검증)

```bash
npm install
npm run dev        # http://127.0.0.1:5173
npm test           # Vitest 176개 테스트
npm run build      # tsc --noEmit && vite build → dist/
npm run preview    # 빌드 결과를 로컬에서 확인
```

`npm run build`는 타입 오류 0개일 때만 통과합니다.

## 정적 호스팅 배포

빌드 결과물은 `dist/` 하나이고, 자산 경로가 **상대 경로(`./assets/...`)** 라서
도메인 루트든 하위 경로든 그대로 올리면 동작합니다.

- **Vercel**: 저장소를 연결하면 끝. 루트의 `vercel.json`이 모든 경로를 `index.html`로 rewrite 합니다.
- **Netlify**: Build command `npm run build`, Publish directory `dist`. `public/_redirects`가 SPA fallback을 처리합니다.
- **GitHub Pages**: 한 줄로 배포합니다.
  ```bash
  npm run deploy:gh-pages     # build → dist/ → gh-pages 브랜치 force push
  ```
  스크립트는 `scripts/deploy-gh-pages.mjs` 이고, GitHub Actions 워크플로를 쓰지 않습니다
  (`.github/workflows/` 쓰기 권한이 없는 환경에서도 됨). dist/ 에 `.nojekyll` 을 넣어
  Jekyll 처리를 끕니다.

  **처음 한 번만** 저장소 Settings → Pages 에서 Source 를 `Deploy from a branch`,
  Branch 를 `gh-pages` / `/ (root)` 로 지정하세요. CLI 로는:
  ```bash
  gh api -X POST repos/Kinam80/quick-life-tools/pages \
    -f 'source[branch]=gh-pages' -f 'source[path]=/'
  ```
  기본 주소: <https://kinam80.github.io/quick-life-tools/>

  **커스텀 도메인**: <https://tools.hancum.com/>
  - `public/CNAME` 에 도메인 한 줄이 있고, 빌드하면 `dist/CNAME` 으로 복사돼 `gh-pages` 루트에 올라갑니다.
    (배포 스크립트가 `dist/CNAME` 이 없으면 중단합니다)
  - DNS 는 도메인 등록업체에서 **`tools` CNAME → `kinam80.github.io`** 한 줄이면 됩니다.
  - HTTPS 인증서는 GitHub Pages 가 DNS 확인 후 자동 발급합니다(보통 수 분~수십 분).

  하위 경로(`/quick-life-tools/`)에서 새로고침해도 열리도록 `dist/404.html`이 도구·안내 경로를
  해시 라우트로 바꿔 줍니다. 자산은 상대 경로(`./assets/...`)라 루트·하위 경로 모두에서 동작합니다.
  절대 경로로 고정해야 할 때만 `VITE_BASE_PATH=/quick-life-tools/ npm run build` 처럼 지정합니다.

### 라우팅·딥링크

사이트 주소는 **`https://tools.hancum.com`** 이고, canonical 은 `https://tools.hancum.com/currency/` 처럼
각 화면의 **정적 경로**입니다. 앱 내부 이동은 여전히 해시 라우트(`.../#/currency`)를 씁니다.

`npm run build` 끝에 `scripts/prerender-routes.mjs` 가 화면별 정적 HTML(`dist/currency/index.html` 등)과
`sitemap.xml` 을 만들고, 각 화면의 canonical·og:url 을 자기 주소로 바꿉니다.
그래도 아래 주소들은 모두 같은 화면으로 들어옵니다.

- `/currency`, `/about`, `/privacy`, `/contact`, `/stats` (Vercel/Netlify rewrite, GitHub Pages 404.html)
- `/?tool=currency`, `/?page=about`
- `/quick-life-tools/about/` (하위 경로 배포)

앱이 뜨는 순간 `src/lib/deeplink.ts`가 경로/쿼리를 해시 라우트로 정규화합니다.
`GitHub Pages`의 404.html 리다이렉트 스크립트도 같은 목록을 씁니다.

`npm run build`는 `scripts/prerender-routes.mjs`로 화면별 정적 HTML(`dist/currency/index.html` 등)을
함께 만듭니다. 그래서 `/quick-life-tools/currency` 같은 딥링크도 **HTTP 404가 아니라 200**으로
응답하고(=검색엔진·링크 미리보기에 안전), 앱이 뜨자마자 `#/currency`로 정규화됩니다.
알 수 없는 주소만 `404.html` 안내 화면을 씁니다.

## 환경 변수

`.env.example`을 복사해 `.env`를 만드세요. **광고를 켜지 않으면 아무 설정도 필요 없습니다.**

```dotenv
VITE_AD_MODE=                # 빈 값/off(기본) | mock | adsense
VITE_ADSENSE_CLIENT=         # adsense일 때만: ca-pub-...
VITE_ADSENSE_SLOT=           # 광고 슬롯 ID
VITE_GA_MEASUREMENT_ID=      # 비우면 GA4 꺼짐. 예: G-XXXXXXXXXX
VITE_VISIT_COUNTER_NAMESPACE=kinam80-quick-life-tools   # 비우거나 off 면 카운터 호출 안 함
```

### 방문자 통계 (비용 0원)

두 가지가 함께 동작하고, 둘 다 **설정이 없으면 조용히 꺼집니다.**

1. **GA4** (`src/lib/analytics.ts`) — `VITE_GA_MEASUREMENT_ID` 가 있을 때만 `gtag.js` 를 동적으로
   불러옵니다. HashRouter 라서 자동 page_view 를 끄고(`send_page_view: false`), 라우트가 바뀔 때마다
   `page_view` 를 직접 보냅니다(`page_path` 는 `/currency` 같은 경로).
   켜는 방법(1분): [analytics.google.com](https://analytics.google.com) → 관리 → 데이터 스트림 →
   웹 스트림 추가(주소 `https://tools.hancum.com/`) → 측정 ID(`G-...`) 복사 →
   `.env.local` 에 `VITE_GA_MEASUREMENT_ID=G-...` → `npm run deploy:gh-pages`.
2. **누적 방문 카운터** (`src/lib/visits.ts`) — 로그인 없이 숫자를 볼 수 있게 무료 공개 카운터
   [abacus.jasoncameron.dev](https://abacus.jasoncameron.dev) 를 씁니다. 브라우저 세션당 1회만
   기록해 새로고침으로 숫자가 부풀지 않고, 응답이 없으면 화면에 숫자 대신 안내만 표시합니다.
   누구나 호출할 수 있는 공개 카운터라 정확도는 참고용이고, 정확한 분석은 GA4를 쓰세요.
3. **이 브라우저 이용 기록** — `qlt:stats:v1`(localStorage)에 연 횟수·화면별 조회를 남기고
   `#/stats` 에서 보여 줍니다. 기기 밖으로 나가지 않고, 화면에서 바로 지울 수 있습니다.

> 가짜 방문자 수는 어디에도 없습니다. 집계에 실패하면 `#/stats` 는 "집계 서버에 연결할 수 없음"을
> 표시합니다.

### 광고 정책 (`src/lib/adManager.ts`)

- 노출 위치는 **메인 허브 하단**과 **각 도구 결과 카드 아래** 두 곳뿐입니다.
  입력을 가리는 전면 광고·팝업은 없습니다.
- `off`(기본, 미설정): 광고 영역을 **아예 그리지 않습니다.** 승인 전에 빈 박스나 어긋난 레이아웃이 남지 않습니다.
- `mock`: 개발·화면 확인용. 실제 광고 요청 없이 자체 도구 추천 카드를 '함께 보기'로 표시합니다.
- `adsense`: 스크립트 로드 실패·애드블록·타임아웃이면 슬롯을 **통째로 숨겨** 빈 공간이 남지 않습니다.
- `adsense`인데 클라이언트 ID가 없으면 광고를 끕니다(자리도 남기지 않음).
- 광고 슬롯에는 고정 최소 높이를 두지 않아, 채워지지 않을 때 빈 박스가 생기지 않습니다.

## 환율 데이터와 오프라인 동작

무료·키 불필요 API 두 곳을 순서대로 시도합니다.

1. `open.er-api.com/v6/latest/USD` (달러 기준 160여 개 통화)
2. `cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/krw.json` (원화 기준)

- 성공한 환율은 `localStorage`(`qlt:fx:cache:v1`)에 저장하고 **6시간** 동안 재사용합니다.
- 네트워크가 없거나 두 곳 모두 실패하면 ① 마지막 저장 환율 → ② 내장 기본 환율 순으로 계산합니다.
- 화면에는 항상 **출처와 기준 시각**이 표시되고, 기본값/오래된 캐시일 때는 그 사실을 따로 알려 줍니다.
- 지원 통화(18종): KRW·USD·JPY·EUR·CNY·GBP·AUD·CAD·HKD·SGD·TWD·THB·VND·PHP·CHF·MYR·IDR·NZD
- 어떤 조합이든 `1단위당 원화` 표를 기준으로 교차 환율을 계산합니다. (예: 1 USD = USD 원화값 ÷ JPY 원화값 JPY)
- 화면의 환율 칸을 직접 고쳐 쓰면 그 값으로 계산하고(`직접 입력` 표시), **실시간 환율로 되돌리기** 버튼으로 원래 환율로 돌아옵니다.
- 환율 칸이 비었거나 0·문자면 실시간 환율로 계산하면서 그 사실을 안내합니다.
- 기본 환율은 `src/lib/exchangeRate.ts`의 `DEFAULT_KRW_PER_UNIT`에서 바꿀 수 있습니다.

> 면세 한도($200 / $150)는 목록통관 기준의 **참고용**입니다. 실제 관세는 품목·배송비·신고가에 따라 달라집니다.

## 입력 오류와 초기화

- 숫자 자리에 문자를 넣으면 `숫자만 입력해 주세요. 예: 1,000`처럼 필드 아래에 안내하고 `aria-invalid`를 표시합니다.
- 단위 변환기: 같은 단위 종류의 처음 값으로 되돌리는 **초기화** 버튼
- 정산 계산기: 모든 입력을 기본값으로 되돌리는 **초기화** 버튼, 퍼센트 입력 오류 안내
- 환율 계산기: 잘못된 직접 입력 환율은 실시간 환율로 계산 중임을 알리고 **실시간 환율로 되돌리기** 제공
- 글자 수: **전체 지우기**, 랜덤 뽑기: 항목이 비면 입력 안내, 작명: **다시 뽑기**

## 테스트

```bash
npm test
```

- `src/lib/*.test.ts`: 단위 변환, 정산·퍼센트, 글자 수/바이트, 랜덤(시드 고정), 이름 조합(4×4×3 조합 전수), 환율 파싱(18종·교차 환율)·캐시·오프라인 fallback, localStorage, 딥링크(도구·안내 페이지), 광고 설정
- `src/pages/*.test.tsx`: 7개 도구의 입력→결과 통합 테스트, 통화 자유 선택·⇅ 바꾸기·환율 직접 입력/되돌리기, 복사, 즐겨찾기, 룰렛 애니메이션(fake timer), 안내 페이지 3종·도구 안내 블록·입력 오류 안내(`InfoPages.test.tsx`)
- `src/App.test.tsx`: 라우팅, 허브 검색·최근 사용·분류·FAQ, 라우트별 `<title>`/`<meta description>`, 상단 네비·푸터, 다음 도구 추천
- `src/components/AdSlot.test.tsx`: off(미표시), mock 추천 카드, 애드블록/로드 실패 시 슬롯 collapse

현재: **22개 파일 / 176개 테스트 통과**.

## 개인정보

- 회원가입·로그인·서버 저장이 없습니다. 입력한 금액·글·이름은 브라우저 메모리에서만 계산됩니다.
- 브라우저에 남는 것은 최근 사용 도구, 이름 즐겨찾기, 환율 캐시뿐이며 `localStorage`에서 직접 지울 수 있습니다.
- `localStorage` 키: `qlt:recent:v1`, `qlt:naming:favorites:v1`, `qlt:fx:cache:v1`
- 자세한 내용은 사이트의 `#/privacy`(개인정보처리방침) 페이지와 같습니다.

## 폴더 구조

```text
src/
  App.tsx                 # HashRouter 라우트 (허브 + 도구 6 + 안내 3 + 404), 공통 레이아웃
  main.tsx                # 딥링크 정규화 후 렌더
  components/             # SiteNav, SiteFooter, SiteLayout, ToolGuide, ToolHeader, ResultCard, CopyButton, AdSlot 등
  pages/                  # HubPage + 도구 6개 + About/Privacy/Contact + 404
  lib/
    tools.ts              # 도구 메타데이터·검색 필터·홈 분류(TOOL_GROUPS)
    toolGuides.ts         # 도구별 안내 블록 문구
    site.ts               # 안내 페이지 경로·문의 이메일/이슈 주소·배포 URL
    analytics.ts          # GA4(gtag) 동적 로드·SPA page_view
    visits.ts             # 이 브라우저 이용 기록 + 누적 방문 카운터
    units.ts              # 단위 변환 순수 함수
    calc.ts               # 더치페이·퍼센트 계산
    textCount.ts          # 글자/바이트 카운터
    random.ts             # 시드 RNG·셔플·뽑기
    naming.ts             # 이름 조합 엔진
    exchangeRate.ts       # 환율 파싱·캐시·fallback·관세 한도
    storage.ts            # localStorage 안전 래퍼·최근 사용·즐겨찾기
    deeplink.ts           # 경로/쿼리 → 해시 라우트 (도구·안내 페이지)
    seo.ts                # 라우트별 title/description/OG/robots
    adManager.ts          # 광고 모드(off/mock/adsense)·스크립트 로드·collapse
public/                   # 404.html(GitHub Pages), _redirects(Netlify), robots.txt, .nojekyll
scripts/                  # deploy-gh-pages.mjs (배포), prerender-routes.mjs (화면별 정적 HTML)
```

## 배포 전 확인 (운영자 체크포인트)

1. **도메인 연결**: `tools.hancum.com` CNAME → `kinam80.github.io` (등록업체 DNS), `public/CNAME` 유지.
   OG 태그(`og:url`·`og:image`)는 이 도메인 기준 절대 주소로 들어가 있습니다(`public/og-image.png`, 1200×630).
2. **문의 창구**: `src/lib/site.ts`의 `CONTACT_EMAIL`(`hancum2@gmail.com`)과 `CONTACT_ISSUES_URL`(공개 저장소 이슈)을 씁니다. 주소가 바뀌면 이 파일만 고치면 문의·개인정보처리방침에 함께 반영됩니다.
3. **사업자 정보**: 현재 사업자등록번호·상호·주소를 표시하지 않습니다. 표시가 필요하면 실제 정보만 추가하세요.
4. **AdSense**: 승인 후 `VITE_AD_MODE=adsense`, `VITE_ADSENSE_CLIENT`, `VITE_ADSENSE_SLOT`을 실제 값으로 설정하고 재배포하세요. 승인 전에는 `VITE_AD_MODE`를 비워 두세요.
5. **검색 등록**: 도메인 확정 후 `robots.txt`에 sitemap을 추가하고 Search Console·네이버 서치어드바이저에 등록하세요.

## 디자인 원칙

- 360~480px 모바일 기준, 엄지로 누르기 좋은 48~56px 버튼. 900px 이상에서는 760px로 넓혀 3열 카드
- 입력 즉시 결과 (서버 왕복 없음, 계산은 `<0.1s`)
- 다크 모드 자동 대응 (`prefers-color-scheme`), `prefers-reduced-motion` 존중
- 한 화면에 입력과 결과가 같이 보이도록 결과 카드를 입력 바로 아래에 배치
