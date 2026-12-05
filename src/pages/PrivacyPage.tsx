import { Link } from "react-router-dom";
import { SITE_NAME, usePageMeta } from "../lib/seo";
import { CONTACT_EMAIL } from "../lib/site";

const DESCRIPTION =
  "퀵생활도구 개인정보처리방침. 회원가입 없이 브라우저에서만 계산하며, 브라우저에 저장되는 항목과 환율 API·Google AdSense 같은 외부 서비스 이용, 이용자의 선택 방법을 안내합니다.";

const EFFECTIVE_DATE = "2026년 12월 5일";

export default function PrivacyPage() {
  usePageMeta({ title: `개인정보처리방침 · ${SITE_NAME}`, description: DESCRIPTION });

  return (
    <div className="page info-page">
      <header className="info-header">
        <p className="info-eyebrow">개인정보처리방침</p>
        <h1 className="info-title">개인정보처리방침</h1>
        <p className="info-lead">
          {SITE_NAME}는 이용자의 개인정보를 최소한으로 다룹니다. 계정도, 입력값을 모으는 서버도
          없습니다. 이 문서는 실제 동작을 기준으로 무엇이 어디에 남는지 설명합니다.
        </p>
        <p className="info-date">시행일 {EFFECTIVE_DATE}</p>
      </header>

      <section className="info-section">
        <h2>1. 수집하는 개인정보</h2>
        <p>
          {SITE_NAME}는 회원가입·로그인·결제 기능이 없으며, 이름·전화번호·이메일·주소 같은
          개인정보를 입력받아 저장하지 않습니다. 환율 계산기의 금액, 글자 수 세기의 글, 정산
          금액, 뽑기 항목, 작명 키워드도 서버로 전송되지 않고 이용자의 브라우저 안에서만
          계산됩니다.
        </p>
        <p>
          따라서 운영자는 이용자가 어떤 금액을 계산했는지, 어떤 글을 붙여넣었는지 알 수 없습니다.
        </p>
      </section>

      <section className="info-section">
        <h2>2. 브라우저에 저장되는 정보</h2>
        <p>
          편의 기능을 위해 아래 항목을 이용자의 브라우저 저장 공간(localStorage)에만 저장합니다.
          서버나 운영자의 기기로 전송되지 않습니다.
        </p>
        <ul className="info-list">
          <li>
            <code>qlt:recent:v1</code> — 최근 사용한 도구 이름 최대 3개 (홈의 '최근 사용' 표시용)
          </li>
          <li>
            <code>qlt:naming:favorites:v1</code> — 이름 조합기에서 즐겨찾기한 이름
          </li>
          <li>
            <code>qlt:fx:cache:v1</code> — 마지막으로 받은 환율과 받은 시각 (6시간 동안 재사용,
            오프라인 계산용)
          </li>
          <li>
            <code>qlt:stats:v1</code> — 이 브라우저에서 사이트를 연 횟수와 화면별 열람 횟수 (
            <Link to="/stats">이용 통계</Link> 화면 표시용)
          </li>
        </ul>
        <p>
          이와 함께 방문 카운터의 중복 집계를 막기 위해 브라우저 세션 저장소(sessionStorage)에
          <code>qlt:counter:session:v1</code> 표시를 남깁니다. 탭을 닫으면 사라집니다.
        </p>
        <p>
          이 정보는 브라우저 설정의 '사이트 데이터 삭제' 또는 '쿠키 및 사이트 데이터 지우기'로
          언제든 직접 삭제할 수 있습니다. 삭제하면 최근 사용 목록과 즐겨찾기가 초기화되고, 환율은
          다시 받아옵니다.
        </p>
      </section>

      <section className="info-section">
        <h2>3. 외부 서비스 이용</h2>
        <p>
          환율을 표시하기 위해 무료 공개 API(open.er-api.com, jsDelivr의 currency-api)에 요청을
          보냅니다. 이때 해당 서비스에는 접속 IP, 브라우저 종류 같은 일반적인 통신 정보가 전달될
          수 있으며, 계산 금액이나 입력한 글은 전달되지 않습니다. 각 서비스의 처리는 해당
          서비스의 정책을 따릅니다.
        </p>
        <p>
          사이트를 제공하는 호스팅 사업자(예: Vercel, Netlify, GitHub Pages)는 서비스 운영과
          보안을 위해 접속 기록을 남길 수 있습니다. 이는 운영자가 별도로 이용자를 식별하는 데
          사용하지 않습니다.
        </p>
        <p>
          방문 수를 세기 위해 무료 공개 카운터(abacus.jasoncameron.dev)에 접속할 때마다 숫자를
          올리는 요청을 보냅니다. 이 요청에는 쿠키나 입력값이 포함되지 않고, 해당 서비스에는 일반적인
          통신 정보(접속 IP·브라우저 종류)만 전달됩니다. 같은 방문이 중복으로 세어지지 않도록
          브라우저 세션당 한 번만 보냅니다.
        </p>
        <p>
          운영자가 Google Analytics 4 측정 ID를 설정한 경우, 방문자 수·유입 경로·기기 같은 통계를
          위해 Google Analytics 스크립트가 함께 로드되어 쿠키를 사용할 수 있습니다. 측정 ID가
          설정되지 않은 동안에는 이 스크립트를 전혀 불러오지 않습니다. 자세한 내용은{" "}
          <a href="https://policies.google.com/privacy" target="_blank" rel="noreferrer noopener">
            Google 개인정보처리방침
          </a>
          을 참고하세요. 브라우저에서 쿠키를 막거나 광고·추적 차단기를 써도 모든 계산 기능은 그대로
          동작합니다.
        </p>
      </section>

      <section className="info-section">
        <h2>4. 광고와 쿠키</h2>
        <p>
          {SITE_NAME}는 운영 비용을 위해 Google AdSense 광고를 표시할 수 있습니다. 광고가
          표시되는 경우 Google과 그 파트너는 쿠키를 사용해 이용자의 이전 방문 기록을 바탕으로
          광고를 게재할 수 있습니다.
        </p>
        <p>
          Google의 광고 쿠키 사용에 대한 자세한 내용과 맞춤 광고 해제 방법은 Google 광고 정책
          페이지(<a href="https://policies.google.com/technologies/ads" target="_blank" rel="noreferrer noopener">policies.google.com/technologies/ads</a>)와
          광고 설정(<a href="https://adssettings.google.com" target="_blank" rel="noreferrer noopener">adssettings.google.com</a>)에서
          확인할 수 있습니다. 브라우저에서 쿠키를 차단해도 계산 기능은 그대로 동작하며, 이 경우
          광고만 표시되지 않습니다.
        </p>
        <p>
          광고가 설정되지 않은 상태에서는 광고 스크립트를 불러오지 않고, 광고 슬롯도 화면에
          그리지 않습니다.
        </p>
      </section>

      <section className="info-section">
        <h2>5. 아동의 개인정보</h2>
        <p>
          이 사이트는 만 14세 미만 아동을 주 대상으로 하지 않으며, 아동을 포함한 어떤 이용자로부터도
          개인정보를 수집하지 않습니다.
        </p>
      </section>

      <section className="info-section">
        <h2>6. 이용자의 권리와 문의</h2>
        <p>
          저장된 정보를 확인·삭제하려면 브라우저의 사이트 데이터 삭제 기능을 사용하시면 됩니다.{" "}
          <Link to="/stats">이용 통계</Link> 화면에서도 이 브라우저에 쌓인 기록을 바로 지울 수
          있습니다. 그 밖에 개인정보 처리에 관한 문의, 오류 신고는{" "}
          <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a> 또는{" "}
          <Link to="/contact">문의 안내</Link>의 창구로 보내 주세요.
        </p>
      </section>

      <section className="info-section">
        <h2>7. 방침의 변경</h2>
        <p>
          기능이 추가되거나 관련 법령·서비스 정책이 바뀌면 이 페이지를 통해 변경 내용과 시행일을
          알립니다. 중요한 변경이 있을 때는 사이트 화면에서도 안내합니다.
        </p>
      </section>

      <p className="info-footnote">
        이 방침은 {SITE_NAME}의 실제 동작을 기준으로 작성되었습니다. 문의:{" "}
        <Link to="/contact">문의 안내</Link>
      </p>
    </div>
  );
}
