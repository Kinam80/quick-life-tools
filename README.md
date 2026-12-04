# ⚡ 퀵생활도구 (quick-life-tools)

로그인도, 설치도 없이 **3초 만에 끝내는 생활 유틸 6종**.
휴대폰 브라우저에서 한 손으로 쓰도록 만든 모바일 우선 정적 웹앱입니다.

- 🔗 저장소: <https://github.com/Kinam80/quick-life-tools>
- 🧱 스택: Vite 7 · React 19 · TypeScript · React Router 7 · Vitest + Testing Library(jsdom)
- 💸 유료 API 0개: 모든 계산은 브라우저에서, 환율만 무료 공개 API + 캐시 사용

## 6가지 도구

| 도구 | 경로 | 하는 일 |
| --- | --- | --- |
| 💵 환율·해외직구 감각 계산기 | `#/currency` | 18개 통화를 아무 조합으로나(KRW↔외화, 외화↔외화) 실시간 환율로 변환, 환율 직접 입력·되돌리기, 미국 $200 / 기타 $150 면세 한도 경고, 무료 환율 캐시·오프라인 fallback |
| 📐 생활 단위 변환기 | `#/unit` | 평↔㎡, 인치↔cm, 피트·마일↔m·km, 온스·파운드↔g·kg, 화씨↔섭씨 양방향 변환 + 생활 프리셋 |
| 🧾 모임 정산·더치페이 & 퍼센트 | `#/calc` | N빵 1인당 금액·나머지(10/100/1,000원 올림·버림), 카톡 정산 문구 복사, 퍼센트 3종 |
| 🔢 글자 수·바이트 세기 | `#/text-count` | 공백 포함/제외, UTF-8·EUC-KR 바이트, 줄·문단·단어 수 실시간 |
| 🎲 랜덤 뽑기·순서 정하기 | `#/random` | 메뉴/당첨자 뽑기(룰렛 애니메이션, 이전 당첨자 제외), 참가자 순서 섞기 |
| ✨ 이름·닉네임·팀명 조합기 | `#/naming` | 용도·분위기·글자 수·키워드로 후보 10개, 즐겨찾기(localStorage), 원클릭 복사 |

메인 허브(`#/`)에는 **즉시 검색**, **최근 사용 도구 3개**, 6개 도구 카드가 있습니다.
결과 화면 아래에는 다음에 쓸 만한 도구를 추천하는 버튼이 붙습니다. (예: 환율 → 더치페이)

## 빠르게 실행하기

Node.js 20+ 가 필요합니다. (개발 환경에서는 Node 22로 검증)

```bash
npm install
npm run dev        # http://127.0.0.1:5173
npm test           # Vitest 125개 테스트
npm run build      # tsc --noEmit && vite build → dist/
npm run preview    # 빌드 결과를 로컬에서 확인
```

`npm run build`는 타입 오류 0개일 때만 통과합니다.

## 정적 호스팅 배포

빌드 결과물은 `dist/` 하나이고, 자산 경로가 **상대 경로(`./assets/...`)** 라서
도메인 루트든 하위 경로든 그대로 올리면 동작합니다.

- **Vercel**: 저장소를 연결하면 끝. 루트의 `vercel.json`이 모든 경로를 `index.html`로 rewrite 합니다.
- **Netlify**: Build command `npm run build`, Publish directory `dist`. `public/_redirects`가 SPA fallback을 처리합니다.
- **GitHub Pages**: `npm run build` 후 `dist/` 내용을 Pages 브랜치(또는 `gh-pages`)에 올리면 됩니다.
  하위 경로(`/quick-life-tools/`)에서 새로고침해도 열리도록 `dist/404.html`이 도구 경로를 해시 라우트로 바꿔 줍니다.
  ```bash
  npm run build
  npx gh-pages -d dist      # gh-pages 패키지를 쓰는 경우
  ```
  또는 저장소 Settings → Pages 에서 배포 브랜치를 지정하세요.

### 라우팅·딥링크

canonical 주소는 해시 라우트입니다: `.../#/currency`.

그래도 아래 주소들은 모두 같은 화면으로 들어옵니다.

- `/currency` (Vercel/Netlify rewrite, GitHub Pages 404.html)
- `/?tool=currency`
- `/quick-life-tools/currency/` (하위 경로 배포)

앱이 뜨는 순간 `src/lib/deeplink.ts`가 경로/쿼리를 해시 라우트로 정규화합니다.
`GitHub Pages`의 404.html 리다이렉트 스크립트도 같은 규칙을 씁니다.

## 환경 변수

`.env.example`을 복사해 `.env`를 만드세요. **광고를 켜지 않으면 아무 설정도 필요 없습니다.**

```dotenv
VITE_AD_MODE=mock            # mock(기본) | adsense
VITE_ADSENSE_CLIENT=         # adsense일 때만: ca-pub-...
VITE_ADSENSE_SLOT=           # 광고 슬롯 ID
```

### 광고 정책 (`src/lib/adManager.ts`)

- 노출 위치는 **메인 허브 하단**과 **각 도구 결과 카드 아래** 두 곳뿐입니다.
  입력을 가리는 전면 광고·팝업은 없습니다.
- `mock`: 실제 광고 요청 없이 자체 도구 홍보 카드를 보여 줍니다. (개발/미설정 기본값)
- `adsense`: 스크립트 로드 실패·애드블록·타임아웃이면 슬롯을 **통째로 숨겨** 빈 공간이 남지 않습니다.
- `adsense`인데 클라이언트 ID가 없으면 자동으로 `mock`으로 내려갑니다.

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
- 기본 환율은 `src/lib/exchangeRate.ts`의 `DEFAULT_KRW_PER_UNIT`에서 바꿀 수 있습니다.

> 면세 한도($200 / $150)는 목록통관 기준의 **참고용**입니다. 실제 관세는 품목·배송비·신고가에 따라 달라집니다.

## 테스트

```bash
npm test
```

- `src/lib/*.test.ts`: 단위 변환, 정산·퍼센트, 글자 수/바이트, 랜덤(시드 고정), 이름 조합(4×4×3 조합 전수), 환율 파싱(18종·교차 환율)·캐시·오프라인 fallback, localStorage, 딥링크, 광고 설정
- `src/pages/*.test.tsx`: 6개 도구의 입력→결과 통합 테스트, 통화 자유 선택·⇅ 바꾸기·환율 직접 입력/되돌리기, 복사, 즐겨찾기, 룰렛 애니메이션(fake timer)
- `src/App.test.tsx`: 라우팅, 허브 검색·최근 사용, 라우트별 `<title>`/`<meta description>`, 다음 도구 추천
- `src/components/AdSlot.test.tsx`: mock 광고, 애드블록/로드 실패 시 슬롯 collapse

현재: **17개 파일 / 138개 테스트 통과**.

## 개인정보

- 회원가입·로그인·서버 저장이 없습니다. 입력한 금액·글·이름은 브라우저 메모리에서만 계산됩니다.
- 브라우저에 남는 것은 최근 사용 도구, 이름 즐겨찾기, 환율 캐시뿐이며 `localStorage`에서 직접 지울 수 있습니다.
- `localStorage` 키: `qlt:recent:v1`, `qlt:naming:favorites:v1`, `qlt:fx:cache:v1`

## 폴더 구조

```text
src/
  App.tsx                 # HashRouter 라우트 7개 (허브 + 도구 6 + 404)
  main.tsx                # 딥링크 정규화 후 렌더
  components/             # ToolHeader, ResultCard, CopyButton, AdSlot, 세그먼트/칩/스테퍼 등
  pages/                  # HubPage + 도구 6개 페이지
  lib/
    tools.ts              # 도구 메타데이터·검색 필터
    units.ts              # 단위 변환 순수 함수
    calc.ts               # 더치페이·퍼센트 계산
    textCount.ts          # 글자/바이트 카운터
    random.ts             # 시드 RNG·셔플·뽑기
    naming.ts             # 이름 조합 엔진
    exchangeRate.ts       # 환율 파싱·캐시·fallback·관세 한도
    storage.ts            # localStorage 안전 래퍼·최근 사용·즐겨찾기
    deeplink.ts           # 경로/쿼리 → 해시 라우트
    seo.ts                # 라우트별 title/description
    adManager.ts          # 광고 모드·스크립트 로드·collapse
public/                   # 404.html(GitHub Pages), _redirects(Netlify), robots.txt
```

## 디자인 원칙

- 360~480px 모바일 기준, 엄지로 누르기 좋은 48~56px 버튼
- 입력 즉시 결과 (서버 왕복 없음, 계산은 `<0.1s`)
- 다크 모드 자동 대응 (`prefers-color-scheme`), `prefers-reduced-motion` 존중
- 한 화면에 입력과 결과가 같이 보이도록 결과 카드를 입력 바로 아래에 배치
