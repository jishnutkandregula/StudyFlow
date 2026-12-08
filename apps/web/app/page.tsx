import Link from "next/link";
import { ScrollIdentity, EditorialReveal } from "../components/landing/ScrollIdentity";
import { BrandMark } from "../components/BrandMark";
import { ImportArt, EstimateArt, ProtectArt } from "../components/landing/FoundationArt";
import { ThemeToggle } from "../components/ThemeToggle";
import { HeroDemo } from "../components/landing/HeroDemo";
import { HeroMotion } from "../components/landing/HeroMotion";
import { LandingIntro } from "../components/landing/LandingIntro";
import { FlowStory } from "../components/landing/FlowStory";
import { LandingEntry } from "../components/landing/LandingEntry";

export default function Home() {
  return <main className="sf-landing" id="top">
    <LandingIntro />
    <LandingEntry />
    <div className="sf-ambient" aria-hidden="true" />
    <div className="sf-frame" aria-hidden="true" />
    <a href="#main-content" className="sf-skip-link">Skip to content</a>
    <header className="sf-nav"><Link href="/" className="sf-wordmark" aria-label="StudyFlow home"><BrandMark weight={8} /><span>StudyFlow</span></Link><nav aria-label="Main navigation"><a href="#how-it-works">The approach</a><a href="#sample">See it work</a></nav><div className="sf-nav-actions"><ThemeToggle /><Link href="/app" className="sf-button sf-button-small">Open planner <span aria-hidden="true">↗</span></Link></div></header>
    <section className="sf-hero" id="main-content">
      <div className="sf-hero-copy"><p className="sf-overline">AN ACADEMIC RECOVERY ENGINE</p><h1>Your week<br />can change.<br /><span>Find your way.</span></h1><p className="sf-hero-description">See what fits around your life. Understand where the pressure is. Make a plan for what comes next.</p><div className="sf-hero-actions"><Link className="sf-button" href="/app">Find my flow <span aria-hidden="true">↗</span></Link><a className="sf-text-button" href="#sample">Explore a real example ↓</a></div></div>
      <HeroMotion />
      <div className="sf-hero-foot"><span>YOUR WORKLOAD. YOUR CAPACITY. YOUR CALL.</span><a href="#how-it-works">Scroll to explore ↓</a></div>
    </section>
    <ScrollIdentity />
    <EditorialReveal />
    <FlowStory />
    <section className="sf-sample-section" id="sample"><div className="sf-section-label"><span>02 / SEE THE TRADEOFF</span><Link href="/app?sample=1">Open the sample workspace ↗</Link></div><div className="sf-section-heading"><h2>A lost evening.<br />An informed next move.</h2><p>Follow one fictional week through a disruption and a computed recovery option. Making room may mean changing a limit. It doesn’t mean the pressure disappears.</p></div><HeroDemo /></section>
    <section className="sf-foundations"><div className="sf-section-label"><span>03 / GROUNDED IN YOUR REAL WEEK</span></div><h2>Less guesswork.<br />More understanding.</h2><div className="sf-feature-grid">
      <article><span className="sf-feature-number">01</span><ImportArt /><h3>Your work, reviewed.</h3><p>Connect your Canvas calendar feed or personal token. Choose courses and review every assignment before importing.</p><span className="sf-feature-detail">You decide what enters your plan.</span></article>
      <article><span className="sf-feature-number">02</span><EstimateArt /><h3>Estimates with reasons.</h3><p>Assignment type, stated word counts, pages and problems inform the time estimate. Logged work helps calibrate your pace.</p><span className="sf-feature-detail">Every number has an explanation.</span></article>
      <article><span className="sf-feature-number">03</span><ProtectArt /><h3>A life outside studying.</h3><p>Google Calendar commitments and Canvas class meetings protect busy time. Set your rhythm, breaks and daily study limits.</p><span className="sf-feature-detail">Your commitments belong in the picture.</span></article>
    </div></section>
    <section className="sf-privacy"><div><span className="sf-overline">PRIVATE BY DESIGN</span><h2>Your week.<br />Your boundaries.</h2><Link href="/privacy" className="sf-text-button">Read the privacy details ↗</Link></div><ul><li><span>01</span><p>Canvas and Google Calendar access stays read-only.</p></li><li><span>02</span><p>Calendar event titles stay in your browser. The planner receives busy times.</p></li><li><span>03</span><p>Canvas credentials are encrypted at rest. Delete your saved data in one click.</p></li></ul></section>
    <section className="sf-closing"><BrandMark /><span className="sf-overline">START WITH WHAT’S POSSIBLE</span><h2>Make room<br />for your next move.</h2><div className="sf-hero-actions"><Link className="sf-button" href="/app">Open StudyFlow ↗</Link><Link className="sf-text-button" href="/app?sample=1">Try the sample week</Link></div></section>
    <footer className="sf-footer"><Link href="/" className="sf-wordmark"><BrandMark weight={8} />StudyFlow</Link><span>Structure for a changing week.</span><Link href="/privacy">Privacy</Link><a href="https://github.com/jishnutkandregula/StudyFlow" target="_blank" rel="noopener noreferrer">Source ↗</a></footer>
  </main>;
}
