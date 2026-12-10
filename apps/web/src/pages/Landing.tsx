import { Link, useNavigate } from 'react-router-dom';
import { CodeEntry } from '../components/CodeEntry';
import { PublicLayout } from '../components/Layout';
import { useDocumentTitle } from '../lib/hooks';
import { saveVoterCode } from '../lib/session-code';

const STEPS = [
  {
    n: '01',
    title: 'Configura la misión',
    text: 'Define el cargo, los candidatos, la fecha de apertura y la de cierre. Dices cuántas personas votarán.',
  },
  {
    n: '02',
    title: 'Reparte los códigos',
    text: 'Quorum genera un código único e irrepetible por votante. Tú los entregas por el canal que prefieras.',
  },
  {
    n: '03',
    title: 'Vota y verifica',
    text: 'Cada persona vota una sola vez y recibe un comprobante. Al cierre, los resultados se revelan solos.',
  },
];

const FEATURES = [
  ['Voto secreto', 'El código y la papeleta se guardan por separado. Nadie puede saber quién votó por quién.'],
  ['Resultados al cierre', 'Mientras las urnas están abiertas no se muestra quién va ganando, ni siquiera al organizador.'],
  ['Cuenta regresiva en vivo', 'Apertura, cierre y participación en tiempo real, sincronizados con el reloj del servidor.'],
  ['Auditoría verificable', 'Cada evento queda encadenado con hashes. Si alguien altera el historial, la cadena se rompe.'],
] as const;

export default function Landing() {
  useDocumentTitle('Quorum · Votaciones transparentes');
  const navigate = useNavigate();

  return (
    <PublicLayout>
      <section className="hero">
        <p className="eyebrow">Centro de control de votaciones</p>
        <h1>
          Decisiones colectivas con <span className="grad">precisión de misión espacial</span>
        </h1>
        <p className="lead">
          Organiza una votación en minutos: crea la elección, entrega códigos únicos y sigue la cuenta regresiva en
          vivo. Los resultados se revelan solo cuando cierran las urnas.
        </p>
        <div className="hero-actions">
          <Link className="btn btn-primary btn-lg" to="/admin/registro">
            Organizar una votación
          </Link>
          <a className="btn btn-ghost btn-lg" href="#votar">
            Tengo un código
          </a>
        </div>
      </section>

      <section id="votar" className="glass code-card" aria-labelledby="votar-title">
        <h2 id="votar-title">¿Vas a votar?</h2>
        <p className="muted">Escribe el código que te entregó el organizador.</p>
        <CodeEntry
          buttonLabel="Entrar a la votación"
          onResolved={(code, result) => {
            saveVoterCode(result.slug, code);
            navigate(result.status === 'open' ? `/e/${result.slug}/votar` : `/e/${result.slug}`);
          }}
        />
      </section>

      <section className="section" aria-labelledby="como-title">
        <h2 id="como-title" className="section-title">
          Así funciona
        </h2>
        <div className="grid-3">
          {STEPS.map((s) => (
            <article className="glass card step" key={s.n}>
              <span className="step-n">{s.n}</span>
              <h3>{s.title}</h3>
              <p>{s.text}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="section" aria-labelledby="conf-title">
        <h2 id="conf-title" className="section-title">
          Diseñada para generar confianza
        </h2>
        <div className="grid-2">
          {FEATURES.map(([title, text]) => (
            <article className="glass card feature" key={title}>
              <h3>{title}</h3>
              <p>{text}</p>
            </article>
          ))}
        </div>
      </section>
    </PublicLayout>
  );
}
