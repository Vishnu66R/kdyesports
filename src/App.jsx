import { useCallback, useEffect, useRef, useState } from 'react'
import { fetchTournaments } from './lib/tournamentsApi'
import TournamentCard from './components/tournaments/TournamentCard'
import TournamentDetailsModal from './components/tournaments/TournamentDetailsModal'
import RegistrationFormModal from './components/tournaments/RegistrationFormModal'
import RegisteredTeamsModal from './components/tournaments/RegisteredTeamsModal'
import AdminPanel from './components/admin/AdminPanel'

// ===== EDIT YOUR CONTENT HERE =====
const CONTACT = {
  whatsapp: 'https://chat.whatsapp.com/YOUR_GROUP_LINK',
  email: 'contact@kdyesports.com',
  instagram: 'https://instagram.com/YOUR_HANDLE',
  instagramHandle: '@your_handle',
  discord: 'https://discord.gg/YOUR_INVITE',
}

const MEDIA = ['Season highlight reel', 'Match day photos', 'Player interviews', 'Bootcamp vlog', 'Clutch moments']
// ==================================

function Arrows({ onScroll }) {
  return (
    <div className="arrows">
      <button className="arrow" aria-label="Previous" onClick={() => onScroll(-1)}>‹</button>
      <button className="arrow" aria-label="Next" onClick={() => onScroll(1)}>›</button>
    </div>
  )
}

// Horizontal scroller with arrows. `heading` is the node shown on the left.
function Slider({ heading, trackClass = '', rowStyle, children }) {
  const track = useRef(null)
  const scroll = (dir) =>
    track.current.scrollBy({ left: dir * track.current.clientWidth * 0.8 })
  return (
    <>
      <div className="row" style={rowStyle}>
        {heading}
        <Arrows onScroll={scroll} />
      </div>
      <div className={`track ${trackClass}`} ref={track}>{children}</div>
    </>
  )
}

function Header() {
  const [open, setOpen] = useState(false)
  const close = () => setOpen(false)
  return (
    <header>
      <div className="bar">
        <a href="#home" className="logo brand">
          <img src="/logo.png" alt="KDY Esports logo" />
          <span><b>KDY</b> <i>ESPORTS</i></span>
        </a>
        <button className="menu" aria-label="Open menu" onClick={() => setOpen(!open)}>☰</button>
        <nav className={open ? 'open' : ''}>
          <a href="#tournaments" onClick={close}>Tournaments</a>
          <a href="#media" onClick={close}>Media</a>
          <a href="#contact" className="cta" onClick={close}>Contact us</a>
        </nav>
      </div>
    </header>
  )
}

function Hero({ featuredTournament }) {
  const slotsText = featuredTournament?.max_teams ? `${featuredTournament.max_teams} SLOTS` : '24 SLOTS'
  const entryText = featuredTournament?.entry_fee_label ? featuredTournament.entry_fee_label.toUpperCase() : '₹10 ENTRY'

  return (
    <div className="hero" id="home">
      <div className="hero-inner">
        <img className="herologo" src="/logo.png" alt="KDY Esports logo" />
        <span className="kdy-tag-crimson">SEASON 01 // BGMI</span>
        <h1 className="hero-headline">
          <span className="kdy-text-gold-metal">KDY</span>{' '}
          <span style={{ color: 'var(--frost)' }}>ESPORTS</span>
        </h1>
        <div className="hero-divider" aria-hidden="true">
          <span className="hero-divider-line" />
          <span className="hero-divider-diamond" />
          <span className="hero-divider-line" />
        </div>
        <p>Built to compete. Driven to win. Follow our tournament runs, watch our highlights and join the community.</p>
        <div className="btns">
          <a href="#tournaments" className="btn">View tournaments</a>
          <a href="#contact" className="btn alt">Join us</a>
        </div>

        <div className="kdy-hero-stats">
          <div className="kdy-hero-stat kdy-glass kdy-hud-corners">
            <strong className="kdy-text-gold-metal">{slotsText}</strong>
            <span>Tournament Cap</span>
          </div>
          <div className="kdy-hero-stat kdy-glass kdy-hud-corners">
            <strong className="kdy-text-gold-metal">{entryText}</strong>
            <span>Per Team</span>
          </div>
          <div className="kdy-hero-stat kdy-glass kdy-hud-corners">
            <strong style={{ color: 'var(--crimson-hi)' }}>LIVE STREAM</strong>
            <span>Semi-Finals+</span>
          </div>
        </div>
      </div>
    </div>
  )
}

function Ticker() {
  const items = ['KDY ESPORTS', 'COMPETE', 'CONQUER']
  const line = Array.from({ length: 4 }).flatMap((_, r) =>
    items.flatMap((t) => [<span key={`${r}${t}s`}>{t}</span>, <em key={`${r}${t}e`}>◆</em>])
  )
  return <div className="ticker"><div>{line}</div></div>
}

function Tournaments({
  tournaments,
  loading,
  error,
  onRetry,
  onSlotsSync,
}) {
  const [selectedSlug, setSelectedSlug] = useState(null)
  const [activeModal, setActiveModal] = useState(null) // null | 'details' | 'register' | 'teams'

  const selectedTournament = tournaments.find((t) => t.slug === selectedSlug) || null
  const activeTournaments = tournaments.filter((t) => t.status !== 'completed')
  const pastTournaments = tournaments.filter((t) => t.status === 'completed')

  return (
    <section id="tournaments">
      <h2>Tournaments</h2>
      <p className="lead">
        Click a tournament below to view rules, register your team, or track live registered slots.
      </p>

      <div className="row">
        <h3>
          <span className="dot gold"></span>Upcoming & Live Tournaments
        </h3>
      </div>

      {loading ? (
        <div className="kdy-tournaments-grid">
          <TournamentCard loading />
        </div>
      ) : error ? (
        <div className="kdy-tournaments-grid">
          <TournamentCard error={error} onRetry={onRetry} />
        </div>
      ) : activeTournaments.length === 0 ? (
        <div className="kdy-empty-card">
          No upcoming tournaments right now. Follow our socials for the next announcement!
        </div>
      ) : (
        <div className="kdy-tournaments-grid">
          {activeTournaments.map((item) => (
            <TournamentCard
              key={item.slug}
              tournament={item}
              onOpen={() => {
                setSelectedSlug(item.slug)
                setActiveModal('details')
              }}
            />
          ))}
        </div>
      )}

      <div className="row">
        <h3>
          <span className="dot grey"></span>Past Tournaments
        </h3>
      </div>

      {pastTournaments.length === 0 ? (
        <div className="kdy-empty-card">
          No past tournaments recorded yet. Completed events and results will appear here.
        </div>
      ) : (
        <div className="kdy-tournaments-grid">
          {pastTournaments.map((item) => (
            <TournamentCard
              key={item.slug}
              tournament={item}
              onOpen={() => {
                setSelectedSlug(item.slug)
                setActiveModal('details')
              }}
            />
          ))}
        </div>
      )}

      {activeModal === 'details' && selectedTournament && (
        <TournamentDetailsModal
          tournament={selectedTournament}
          onClose={() => setActiveModal(null)}
          onRegisterClick={() => setActiveModal('register')}
          onViewTeamsClick={() => setActiveModal('teams')}
        />
      )}

      {activeModal === 'register' && selectedTournament && (
        <RegistrationFormModal
          tournament={selectedTournament}
          onClose={() => setActiveModal(null)}
          onSuccess={onRetry}
          onViewTeams={() => setActiveModal('teams')}
        />
      )}

      {activeModal === 'teams' && selectedTournament && (
        <RegisteredTeamsModal
          slug={selectedTournament.slug}
          tournamentName={selectedTournament.name}
          onClose={() => setActiveModal(null)}
          onSlotsSync={(counts) => onSlotsSync(selectedTournament.slug, counts)}
        />
      )}
    </section>
  )
}

function Media() {
  return (
    <section id="media">
      <Slider heading={<h2>Media</h2>} trackClass="media" rowStyle={{ marginTop: 0 }}>
        {MEDIA.map((m) => (
          <a href="#" className="tile" key={m}>{m}</a>
        ))}
      </Slider>
      <p className="lead" style={{ marginTop: '.5rem' }}>Highlights, clips and behind-the-scenes from the KDY camp.</p>
    </section>
  )
}

function Contact() {
  const items = [
    { icon: '💬', title: 'WhatsApp group', text: 'Join our community chat', href: CONTACT.whatsapp, ext: true },
    { icon: '✉️', title: 'Email', text: CONTACT.email, href: `mailto:${CONTACT.email}` },
    { icon: '📸', title: 'Instagram', text: CONTACT.instagramHandle, href: CONTACT.instagram, ext: true },
    { icon: '🎮', title: 'Discord', text: 'Chat and play with us', href: CONTACT.discord, ext: true },
  ]
  return (
    <section id="contact">
      <h2>Contact us</h2>
      <p className="lead">Join the community, ask about tournaments or talk sponsorships.</p>
      <div className="contact">
        {items.map((c) => (
          <a className="c" key={c.title} href={c.href} {...(c.ext ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>
            <span className="ic">{c.icon}</span>
            <h3>{c.title}</h3>
            <p>{c.text}</p>
          </a>
        ))}
      </div>
    </section>
  )
}

export default function App() {
  const isAdminRoute =
    typeof window !== 'undefined' &&
    window.location.pathname.replace(/\/+$/, '') === '/admin'

  const [tournaments, setTournaments] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const controllerRef = useRef(null)

  const loadTournaments = useCallback(async () => {
    if (isAdminRoute) return
    if (controllerRef.current) {
      controllerRef.current.abort()
    }
    const controller = new AbortController()
    controllerRef.current = controller

    setError('')
    try {
      const data = await fetchTournaments({ signal: controller.signal })
      if (!controller.signal.aborted) {
        setTournaments(data?.tournaments || [])
        setLoading(false)
      }
    } catch (err) {
      if (err?.name === 'AbortError') return
      setError(err?.message || 'Unable to load tournaments.')
      setLoading(false)
    }
  }, [isAdminRoute])

  useEffect(() => {
    if (isAdminRoute) return
    const controller = new AbortController()
    controllerRef.current = controller

    fetchTournaments({ signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted) {
          setTournaments(data?.tournaments || [])
          setLoading(false)
        }
      })
      .catch((err) => {
        if (err?.name === 'AbortError') return
        setError(err?.message || 'Unable to load tournaments.')
        setLoading(false)
      })

    return () => controller.abort()
  }, [isAdminRoute])

  const handleSlotsSync = useCallback((slug, counts) => {
    setTournaments((prev) =>
      prev.map((t) => (t.slug === slug ? { ...t, ...counts } : t))
    )
  }, [])

  if (isAdminRoute) {
    return (
      <>
        <div className="kdy-bg-canvas" aria-hidden="true" />
        <div className="kdy-root-shell">
          <AdminPanel />
        </div>
      </>
    )
  }

  return (
    <>
      <div className="kdy-bg-canvas" aria-hidden="true" />
      <div className="kdy-root-shell">
        <Header />
        <Hero featuredTournament={tournaments[0] || null} />
        <Ticker />
        <Tournaments
          tournaments={tournaments}
          loading={loading}
          error={error}
          onRetry={loadTournaments}
          onSlotsSync={handleSlotsSync}
        />
        <Media />
        <Contact />
        <footer>
          <span className="logo"><b style={{ color: 'var(--gold-hi)' }}>KDY</b> <i style={{ color: 'var(--crimson-hi)', fontStyle: 'normal' }}>ESPORTS</i></span>
          © 2026 KDY Esports. All rights reserved.
        </footer>
      </div>
    </>
  )
}
