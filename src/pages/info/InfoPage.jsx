import { Link } from 'react-router-dom';
import useSeo from '../../seo/useSeo';
import { PAGES } from './content';
import './InfoPage.css';

export default function InfoPage({ page }) {
  const p = PAGES[page];
  const faqLd = p.faq ? { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: p.faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) } : null;
  useSeo({ title: p.title, description: p.description, path: '/' + page, jsonLd: faqLd });
  return <div className="info-page"><div className="container info-container">
    <nav className="info-crumbs"><Link to="/">Главная</Link> / <span>{p.title}</span></nav>
    <h1>{p.title}</h1>
    {p.body}
    {p.faq && <div className="info-faq">{p.faq.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}</div>}
    <nav className="info-more">{Object.entries(PAGES).filter(([k]) => k !== page).map(([k, v]) => <Link key={k} to={'/' + k}>{v.title}</Link>)}<Link to="/services">Монтаж под ключ</Link></nav>
  </div></div>;
}
