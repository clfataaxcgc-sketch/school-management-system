import LandingNavbar from "../../components/landing/LandingNavbar.jsx";
import Hero from "../../components/landing/Hero.jsx";
import TrustedBy from "../../components/landing/TrustedBy.jsx";
import Features from "../../components/landing/Features.jsx";
import HowItWorks from "../../components/landing/HowItWorks.jsx";
import ManagementFeatures from "../../components/landing/ManagementFeatures.jsx";
import AnalyticsShowcase from "../../components/landing/AnalyticsShowcase.jsx";
import MultiTenant from "../../components/landing/MultiTenant.jsx";
import Roles from "../../components/landing/Roles.jsx";
import Pricing from "../../components/landing/Pricing.jsx";
import Testimonials from "../../components/landing/Testimonials.jsx";
import Faq from "../../components/landing/Faq.jsx";
import CallToAction from "../../components/landing/CallToAction.jsx";
import Footer from "../../components/landing/Footer.jsx";

// Public page: shown at "/" and needs no authentication.
export default function LandingPage() {
  return (
    <div className="min-h-screen bg-base-100">
      <LandingNavbar />
      <main>
        <Hero />
        <TrustedBy />
        <Features />
        <HowItWorks />
        <ManagementFeatures />
        <AnalyticsShowcase />
        <MultiTenant />
        <Roles />
        <Pricing />
        <Testimonials />
        <Faq />
        <CallToAction />
      </main>
      <Footer />
    </div>
  );
}
