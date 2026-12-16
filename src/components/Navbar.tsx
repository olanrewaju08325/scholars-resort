import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ThemeToggle } from '@/components/ThemeToggle';
import { PWAInstallButton } from '@/components/PWAInstallButton';

const Navbar = () => {
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  const closeMobileMenu = () => setIsMobileMenuOpen(false);

  return (
    <header className="sticky top-0 z-40 w-full border-b border-border bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80 transition-colors">
      <div className="container mx-auto px-4 flex h-16 items-center justify-between gap-4">
        <Link
          to="/"
          className="flex items-center gap-2.5 font-display text-lg sm:text-xl font-bold text-foreground hover:opacity-90 transition-opacity whitespace-nowrap shrink-0"
        >
          <img
            src="/icon-192.png"
            alt="Scholars Resort"
            className="h-8 w-8 rounded-lg object-cover border border-border shrink-0"
          />
          <span className="font-extrabold tracking-tight text-foreground">
            Scholars <span className="text-primary">Resort</span>
          </span>
        </Link>

        {/* Desktop Menu */}
        <nav aria-label="Main navigation" className="hidden md:flex items-center gap-6">
          <Link to="/" className="text-sm font-semibold text-foreground hover:text-primary transition-colors whitespace-nowrap shrink-0">
            Home
          </Link>
          <Link to="/features" className="text-sm font-semibold text-muted-foreground hover:text-foreground transition-colors whitespace-nowrap shrink-0">
            Features
          </Link>
          <Link to="/pricing" className="text-sm font-semibold text-muted-foreground hover:text-foreground transition-colors whitespace-nowrap shrink-0">
            Pricing
          </Link>
          <Link to="/testimonials" className="text-sm font-semibold text-muted-foreground hover:text-foreground transition-colors whitespace-nowrap shrink-0">
            Testimonies
          </Link>
        </nav>

        <div className="hidden md:flex items-center gap-2.5 shrink-0">
          <PWAInstallButton variant="compact" />
          <ThemeToggle />
          <Button
            asChild
            variant="outline"
            className="font-semibold border-border text-foreground bg-background hover:bg-accent hover:text-accent-foreground min-h-[40px] whitespace-nowrap"
          >
            <Link to="/login">Log In</Link>
          </Button>
          <Button asChild className="font-semibold shadow-sm min-h-[40px] whitespace-nowrap">
            <Link to="/signup">Get Started</Link>
          </Button>
        </div>

        {/* Mobile Menu Toggle */}
        <div className="md:hidden flex items-center gap-1.5 shrink-0">
          <ThemeToggle />
          <button
            type="button"
            onClick={() => setIsMobileMenuOpen((o) => !o)}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-foreground hover:bg-accent transition-colors"
            aria-label={isMobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={isMobileMenuOpen}
          >
            {isMobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
          </button>
        </div>
      </div>

      {/* Mobile Menu Dropdown */}
      {isMobileMenuOpen && (
        <div className="md:hidden border-t border-border bg-background p-4 flex flex-col gap-2 absolute w-full shadow-xl z-50">
          <Link to="/" onClick={closeMobileMenu} className="min-h-[44px] flex items-center text-sm font-semibold text-foreground px-2 rounded-lg hover:bg-muted">
            Home
          </Link>
          <Link to="/features" onClick={closeMobileMenu} className="min-h-[44px] flex items-center text-sm font-semibold text-muted-foreground hover:text-foreground px-2 rounded-lg hover:bg-muted">
            Features
          </Link>
          <Link to="/pricing" onClick={closeMobileMenu} className="min-h-[44px] flex items-center text-sm font-semibold text-muted-foreground hover:text-foreground px-2 rounded-lg hover:bg-muted">
            Pricing
          </Link>
          <Link to="/testimonials" onClick={closeMobileMenu} className="min-h-[44px] flex items-center text-sm font-semibold text-muted-foreground hover:text-foreground px-2 rounded-lg hover:bg-muted">
            Testimonies
          </Link>
          <PWAInstallButton variant="full" className="mt-1" />
          <div className="flex gap-3 pt-3 mt-1 border-t border-border">
            <Button asChild variant="outline" className="flex-1 min-h-[44px] font-semibold" onClick={closeMobileMenu}>
              <Link to="/login">Log In</Link>
            </Button>
            <Button asChild className="flex-1 min-h-[44px] font-semibold" onClick={closeMobileMenu}>
              <Link to="/signup">Get Started</Link>
            </Button>
          </div>
        </div>
      )}
    </header>
  );
};

export default Navbar;
