import { Link } from "react-router-dom";
import { SITE_NAME, usePageMeta } from "../lib/seo";
import { CONTACT_EMAIL, CONTACT_ISSUES_URL, REPO_URL } from "../lib/site";

const DESCRIPTION =
  "퀵생활도구 문의 안내. 오류 신고, 계산 결과 문의, 광고·제휴 문의를 보낼 수 있는 실제 창구와 함께 적어 주시면 좋은 정보를 안내합니다.";

export default function ContactPage() {
  usePageMeta({ title: `문의 안내 · ${SITE_NAME}`, description: DESCRIPTION });

  return (
    <div className="page info-page">
      <header className="info-header">
        <p className="info-eyebrow">문의 안내</p>
        <h1 className="info-title">문의 안내</h1>
        <p className="info-lead">
          계산 결과가 이상하거나, 화면이 깨지거나, 광고·제휴 이야기가 있으시면 아래 창구로 알려
          주세요. 운영자가 직접 확인합니다.
        </p>
      </header>

      <section className="info-section">
        <h2>문의 창구</h2>
        <p>
          아래 이메일로 보내 주세요. 운영자가 직접 읽고 확인합니다. 다른 사람도 참고할 만한 오류나
          개선 의견은 공개 이슈 게시판에 남겨 주시면 더 빨리 고쳐집니다.
        </p>
        <p className="info-cta-row">
          <a className="button primary" href={`mailto:${CONTACT_EMAIL}`}>
            이메일로 문의하기
          </a>
        </p>
        <p className="info-contact-mail">
          <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
        </p>
        <p className="info-cta-row">
          <a
            className="button ghost"
            href={CONTACT_ISSUES_URL}
            target="_blank"
            rel="noreferrer noopener"
          >
            공개 이슈 게시판에 남기기
          </a>
        </p>
        <p className="info-small">
          저장소:{" "}
          <a href={REPO_URL} target="_blank" rel="noreferrer noopener">
            github.com/Kinam80/quick-life-tools
          </a>
        </p>
      </section>

      <section className="info-section">
        <h2>이렇게 적어 주시면 빨라요</h2>
        <ul className="info-list">
          <li>문제가 생긴 도구 이름 (예: 환율 계산, 글자 수)</li>
          <li>사용한 기기와 브라우저 (예: 갤럭시 S23 / 크롬, 아이폰 / 사파리)</li>
          <li>입력한 값과 화면에 나온 결과, 기대했던 결과</li>
          <li>가능하면 화면 캡처</li>
        </ul>
        <p>
          계산 결과 문의는 위 정보가 있으면 원인을 빠르게 찾을 수 있습니다. 환율·단위처럼 기준값이
          있는 계산은 화면에 표시된 출처와 기준 시각도 함께 알려 주세요.
        </p>
      </section>

      <section className="info-section">
        <h2>답변에 대해</h2>
        <p>
          개인이 무료로 운영하는 사이트라 답변까지 시간이 걸릴 수 있습니다. 확인한 내용은 이메일로
          회신하거나 이슈 게시판에 남기며, 고칠 수 있는 문제는 다음 배포에 반영합니다.
        </p>
        <p>
          광고·제휴 문의도 같은 창구로 받습니다. 다만 계산 결과나 화면에 영향을 주는 형태의 광고는
          받지 않습니다.
        </p>
      </section>

      <section className="info-section">
        <h2>보내기 전에 확인해 주세요</h2>
        <p>
          이 사이트는 문의 과정에서도 개인정보를 수집하지 않습니다. 이메일로 보낸 내용은
          운영자에게만 전달되고, 이슈 게시판 글은 공개됩니다. 어느 쪽이든 주민등록번호, 카드번호,
          계좌번호, 비밀번호처럼 민감한 정보는 절대 적지 마세요. 문의에 필요한 최소한의 내용만
          남겨 주시면 됩니다.
        </p>
        <p>
          개인정보 처리 방식은 <Link to="/privacy">개인정보처리방침</Link>에서, 사이트 소개는{" "}
          <Link to="/about">사이트 소개</Link>에서 확인할 수 있습니다.
        </p>
      </section>
    </div>
  );
}
