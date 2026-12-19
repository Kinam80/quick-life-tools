import { Link } from "react-router-dom";
import { SITE_NAME, SITE_TITLE, usePageMeta } from "../lib/seo";
import { TOOLS } from "../lib/tools";

const DESCRIPTION =
  "퀵생활도구는 로그인·설치 없이 쓰는 무료 생활 계산 도구 7종입니다. 무엇을 하는 사이트인지, 어떤 원칙으로 만들고 운영하는지 안내합니다.";

export default function AboutPage() {
  usePageMeta({ title: `사이트 소개 · ${SITE_NAME}`, description: DESCRIPTION });

  return (
    <div className="page info-page">
      <header className="info-header">
        <p className="info-eyebrow">사이트 소개</p>
        <h1 className="info-title">{SITE_NAME}</h1>
        <p className="info-lead">
          회원가입도, 앱 설치도 없이 필요한 계산을 3초 안에 끝내는 생활 도구 모음입니다. 모든
          계산은 지금 보고 있는 브라우저 안에서 이루어집니다.
        </p>
      </header>

      <section className="info-section">
        <h2>무엇을 할 수 있나요?</h2>
        <p>
          간단한 사칙연산 계산기, 환율·해외직구 금액, 평수와 인치 같은 단위, 모임 회비 정산과
          퍼센트, 글자 수와 바이트, 메뉴·당첨자 뽑기, 닉네임·팀명 후보까지 일곱 가지 도구를 한
          사이트에 모았습니다. 검색창에
          '환율', '평수', '더치페이'처럼 상황을 적으면 필요한 도구를 바로 찾을 수 있습니다.
        </p>
        <ul className="info-tool-list">
          {TOOLS.map((tool) => (
            <li key={tool.id}>
              <Link to={tool.path}>
                <span className="info-tool-icon" aria-hidden="true">
                  {tool.icon}
                </span>
                <span className="info-tool-body">
                  <strong>{tool.shortTitle}</strong>
                  <span>{tool.tagline}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section className="info-section">
        <h2>이런 원칙으로 만들었습니다</h2>
        <p>
          <strong>가입 없이 바로.</strong> 계정을 만들지 않아도 모든 기능을 쓸 수 있습니다. 입력한
          금액·글·이름은 서버로 보내지 않고 브라우저 메모리에서만 계산합니다.
        </p>
        <p>
          <strong>결과가 바로 보이게.</strong> 서버를 기다리지 않고 입력하는 즉시 결과가 바뀝니다.
          모바일에서 한 손으로 쓰기 좋은 크기와 간격을 기준으로 화면을 만들었습니다.
        </p>
        <p>
          <strong>되는 대로 정확하게.</strong> 계산식과 단위 기준을 화면에 함께 적어, 결과를 그대로
          믿기 전에 어떤 기준으로 계산했는지 확인할 수 있게 했습니다. 환율처럼 시시각각 바뀌는
          값은 출처와 기준 시각을 항상 표시합니다.
        </p>
        <p>
          <strong>광고는 결과를 가리지 않게.</strong> 광고가 표시되는 경우에도 입력칸이나 결과를
          가리는 팝업·전면 광고는 쓰지 않습니다. 광고가 없는 상태에서는 빈 광고 자리도 남기지
          않습니다.
        </p>
      </section>

      <section className="info-section">
        <h2>운영과 비용</h2>
        <p>
          {SITE_NAME}는 개인이 필요해서 만든 생활 도구를 무료로 공개한 사이트입니다. 서버 비용을
          줄이기 위해 계산은 모두 브라우저에서 처리하고, 환율만 무료 공개 API를 이용합니다. 사이트
          운영에 도움이 되도록 결과 아래에 광고를 표시할 수 있으며, 광고로 인해 기능이 제한되지는
          않습니다.
        </p>
        <p>
          사업자등록번호나 상호처럼 별도로 등록된 정보는 없으며, 그런 정보를 이 사이트에 표시하지
          않습니다. 문의는 <Link to="/contact">문의 안내</Link>에 적힌 창구로 보내 주세요.
        </p>
      </section>

      <section className="info-section">
        <h2>함께 보기</h2>
        <p>
          개인정보를 어떻게 다루는지는 <Link to="/privacy">개인정보처리방침</Link>에서, 오류
          신고와 건의는 <Link to="/contact">문의 안내</Link>에서 확인할 수 있습니다.
        </p>
      </section>

      <p className="info-footnote">{SITE_TITLE}</p>
    </div>
  );
}
