/** 도구 식별자 — 라우트/최근 사용/즐겨찾기 키로 함께 씁니다. */
export type ToolId =
  | "calculator"
  | "currency"
  | "unit"
  | "calc"
  | "text-count"
  | "random"
  | "naming";

export interface ToolMeta {
  id: ToolId;
  /** 해시 라우트 경로 (예: /currency) */
  path: string;
  icon: string;
  title: string;
  /** 카드에서 쓰는 짧은 제목 */
  shortTitle: string;
  /** 카드 한 줄 설명 ("3초 해결" 컨셉) */
  tagline: string;
  /** 검색 필터에 걸리는 키워드 */
  keywords: string[];
  /** SEO description */
  description: string;
  /** 결과 아래에 추천할 다음 도구 */
  next: { id: ToolId; label: string };
  accent: string;
}

export const TOOLS: ToolMeta[] = [
  {
    id: "calculator",
    path: "/calculator",
    icon: "🧮",
    title: "간단 계산기 — 사칙연산",
    shortTitle: "계산기",
    tagline: "더하기·빼기·곱하기·나누기와 퍼센트까지, 3초에 끝내는 기본 계산기",
    keywords: [
      "계산기",
      "계산",
      "사칙연산",
      "더하기",
      "빼기",
      "곱하기",
      "나누기",
      "퍼센트",
      "calc",
      "calculator",
    ],
    description:
      "로그인 없이 바로 쓰는 기본 사칙연산 계산기입니다. 숫자 키패드로 더하기·빼기·곱하기·나누기, 소수점, 부호 바꾸기, 퍼센트를 계산하고 C 로 처음부터 다시 시작할 수 있습니다. 모든 계산은 브라우저 안에서만 이루어집니다.",
    next: { id: "calc", label: "모임 정산으로 나누기" },
    accent: "#0ea5a4",
  },
  {
    id: "currency",
    path: "/currency",
    icon: "💵",
    title: "환율·해외직구 감각 계산기",
    shortTitle: "환율 계산",
    tagline: "18개 통화를 아무거나 골라 자유롭게, 실시간 환율과 직접 입력한 환율로",
    keywords: [
      "환율",
      "달러",
      "엔화",
      "유로",
      "위안",
      "파운드",
      "호주달러",
      "캐나다달러",
      "홍콩달러",
      "싱가포르달러",
      "대만달러",
      "바트",
      "베트남동",
      "페소",
      "프랑",
      "링깃",
      "루피아",
      "뉴질랜드달러",
      "환전",
      "해외직구",
      "직구",
      "관세",
      "면세한도",
      "목록통관",
      "usd",
      "jpy",
      "eur",
      "cny",
      "krw",
      "원화",
      "계산",
    ],
    description:
      "미국 달러·일본 엔·유로·위안을 비롯한 18개 통화를 어떤 조합으로든 자유롭게 바꿔 계산하세요. 실시간 환율을 불러오고, 카드사·환전소 환율은 직접 입력해 덮어쓸 수 있습니다. 미국 $200·기타 국가 $150 관세 면세 한도도 함께 확인하고, 오프라인에서는 마지막 환율로 계산합니다.",
    next: { id: "calc", label: "모임 정산으로 나누기" },
    accent: "#3b82f6",
  },
  {
    id: "unit",
    path: "/unit",
    icon: "📐",
    title: "생활 단위 변환기",
    shortTitle: "단위 변환",
    tagline: "평↔㎡, 인치↔cm, 온스·파운드↔g, 화씨↔섭씨를 실시간으로",
    keywords: [
      "단위",
      "변환",
      "평수",
      "평",
      "제곱미터",
      "㎡",
      "인치",
      "cm",
      "피트",
      "마일",
      "온스",
      "파운드",
      "무게",
      "화씨",
      "섭씨",
      "온도",
      "길이",
      "넓이",
    ],
    description:
      "평↔㎡, 인치↔cm, 피트·마일↔m·km, 온스·파운드↔g·kg, 화씨↔섭씨를 입력하는 즉시 양방향 변환합니다. 10평·24평·55인치·1lb 같은 생활 프리셋과 원클릭 복사까지.",
    next: { id: "currency", label: "해외직구 환율 보기" },
    accent: "#10b981",
  },
  {
    id: "calc",
    path: "/calc",
    icon: "🧾",
    title: "모임 정산·더치페이 & 퍼센트 계산기",
    shortTitle: "정산·퍼센트",
    tagline: "N빵 금액과 카톡 정산 문구, 할인·증감률까지 3초에",
    keywords: [
      "더치페이",
      "n빵",
      "정산",
      "모임",
      "회비",
      "나누기",
      "퍼센트",
      "할인",
      "증감",
      "계산기",
      "카톡",
      "1인당",
    ],
    description:
      "모임 총액과 인원을 넣으면 1인당 금액·나머지를 10원/100원/1,000원 단위로 정리하고 카카오톡에 붙여넣을 정산 문구를 만들어 줍니다. 퍼센트 계산(값의 %·할인가·증감률)도 한 화면에.",
    next: { id: "random", label: "무엇을 먹을지 뽑기" },
    accent: "#f59e0b",
  },
  {
    id: "text-count",
    path: "/text-count",
    icon: "🔢",
    title: "글자 수·바이트 세기",
    shortTitle: "글자 수",
    tagline: "공백 포함/제외, UTF-8·EUC-KR 바이트, 줄 수를 실시간으로",
    keywords: [
      "글자수",
      "글자 수",
      "바이트",
      "byte",
      "자소서",
      "자기소개서",
      "문자",
      "세기",
      "공백",
      "줄수",
      "utf-8",
      "euc-kr",
      "이력서",
    ],
    description:
      "붙여넣은 글의 공백 포함·제외 글자 수, UTF-8/EUC-KR 바이트(한글 2바이트), 줄·문단 수를 동시에 보여 줍니다. 자소서·이력서 글자 제한 확인에 바로 사용하세요.",
    next: { id: "naming", label: "닉네임/제목 뽑기" },
    accent: "#8b5cf6",
  },
  {
    id: "random",
    path: "/random",
    icon: "🎲",
    title: "랜덤 뽑기·순서 정하기",
    shortTitle: "랜덤 뽑기",
    tagline: "점심 메뉴·당첨자 뽑기, 발표 순서까지 공정하게 셔플",
    keywords: [
      "랜덤",
      "뽑기",
      "제비뽑기",
      "추첨",
      "당첨",
      "순서",
      "셔플",
      "점심",
      "메뉴",
      "발표순서",
      "룰렛",
      "사다리",
    ],
    description:
      "메뉴·항목을 줄바꿈이나 쉼표로 넣고 원하는 인원만큼 뽑으세요. 룰렛처럼 돌아가는 애니메이션, 이전 당첨자 제외 재뽑기, 참가자 전원 순서 섞기까지 무료로.",
    next: { id: "naming", label: "팀명 짓기" },
    accent: "#ef4444",
  },
  {
    id: "naming",
    path: "/naming",
    icon: "✨",
    title: "이름·닉네임·팀명 조합기",
    shortTitle: "이름 조합",
    tagline: "게임 닉네임부터 채널명까지, 10개 후보를 바로 뽑아 드려요",
    keywords: [
      "닉네임",
      "이름",
      "팀명",
      "작명",
      "브랜드명",
      "채널명",
      "캐릭터",
      "게임",
      "모임",
      "추천",
      "이름짓기",
    ],
    description:
      "게임 닉네임·모임/팀명·브랜드/채널명·캐릭터 이름을 분위기와 글자 수에 맞춰 10개씩 추천합니다. 마음에 드는 후보는 즐겨찾기하고 원클릭 복사하세요.",
    next: { id: "text-count", label: "글자 수 확인하기" },
    accent: "#ec4899",
  },
];

/** 홈 화면 분류 — 같은 목적의 도구를 묶어 탐색을 돕습니다. */
export interface ToolGroup {
  id: string;
  title: string;
  note: string;
  tools: ToolId[];
}

export const TOOL_GROUPS: ToolGroup[] = [
  {
    id: "money",
    title: "금융·계산",
    note: "계산기와 환율, 정산을 실수 없이",
    tools: ["calculator", "currency", "calc"],
  },
  {
    id: "convert",
    title: "변환·텍스트",
    note: "단위와 글자 수를 바로 확인",
    tools: ["unit", "text-count"],
  },
  {
    id: "fun",
    title: "결정·재미",
    note: "고민될 때는 무작위로 정하기",
    tools: ["random", "naming"],
  },
];

export const TOOL_MAP: Record<ToolId, ToolMeta> = TOOLS.reduce(
  (acc, tool) => {
    acc[tool.id] = tool;
    return acc;
  },
  {} as Record<ToolId, ToolMeta>,
);

export function isToolId(value: string): value is ToolId {
  return Object.prototype.hasOwnProperty.call(TOOL_MAP, value);
}

export function toolByPath(path: string): ToolMeta | undefined {
  const normalized = path.replace(/\/+$/, "") || "/";
  return TOOLS.find((tool) => tool.path === normalized);
}

/** 검색어로 도구를 즉시 필터링합니다. (제목·별칭·설명·키워드) */
export function filterTools(query: string): ToolMeta[] {
  const q = query.trim().toLowerCase();
  if (!q) return TOOLS;
  const tokens = q.split(/\s+/).filter(Boolean);
  return TOOLS.filter((tool) => {
    const haystack = [tool.title, tool.shortTitle, tool.tagline, tool.description, ...tool.keywords]
      .join(" ")
      .toLowerCase();
    return tokens.every((token) => haystack.includes(token));
  });
}
