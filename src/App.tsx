/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { getPublicInquiryRequestId, clearPublicInquiryAttempt } from './core/public-inquiry-attempt';
import { updatePublicInquiryView } from './core/public-inquiry-view';
import React, { useState, useMemo } from 'react';
import {
  CASE_STUDIES,
  ACADEMY_MODULES,
  HERO_IMAGE,
  Property,
  AcademyModule
} from './data/properties.ts';
import { ResilientImage } from './components/ResilientImage.tsx';
import { PatrimonialSimulator } from './components/PatrimonialSimulator.tsx';
import { PropertyDetailModal } from './components/PropertyDetailModal.tsx';
import { SubmitPropertyModal } from './components/SubmitPropertyModal.tsx';
import { AuthAccessButton } from './components/AuthAccessButton.tsx';
import { SoftwareSellerIdentity } from './components/SoftwareSellerIdentity';
import { PasswordResetPage } from './components/PasswordResetPage';
import { isPasswordResetPath } from './core/password-recovery';
import { useAuth } from './core/auth-context.tsx';
import type { TenantBrandingState } from './core/use-tenant-branding';
import { usePublicTenantCatalog } from './core/use-public-tenant-catalog';
import { safeBrandUrl, safeTenantColor, TENANT_DEFAULT_PRIMARY } from './core/tenant-palette';
import { shouldOpenAgencyWorkspace } from './core/agency-workspace-entry';
import { privateEntryRecovery } from './core/private-entry-recovery';
import { isPublicStorefrontPath, isPrincipalHomepage, canonicalPublicAlias, resolvePublicTenantSlug, tenantPublicPath } from './core/public-tenant-route';
import { tenantPrivatePath, canonicalPrivateAlias, isPrivateWorkspacePath } from './core/tenant-links';
import { getCountryOption } from './core/countries';
import { agencyHeroCopy, AGENCY_SERVICE_PROMPT } from './core/public-agency-content';
import { DEFAULT_PUBLIC_PAGE, safePrivacyPolicyDocumentUrl } from './core/public-page-content';
import { supabase } from './lib/supabase';
import { CatalogLocationFilter } from './components/CatalogLocationFilter';
import { matchesCatalogLocation, matchesCatalogSearch, type CatalogLocationSelection } from './core/catalog-location';
import {
  Search,
  ArrowRight,
  Bookmark,
  Scale,
  Check,
  MapPin,
  Phone,
  Mail,
  SlidersHorizontal,
  X
} from 'lucide-react';

const PrivateDashboard = React.lazy(() => import('./modules/dashboard/PrivateDashboard.tsx').then(module => ({ default: module.PrivateDashboard })));
const SuperAdminModule = React.lazy(() => import('./modules/platform/SuperAdminModule'));

const PUBLIC_COMMERCIAL_NAME = 'Sistema Inmobiliario JCO';

export default function App() {
  const [isSuperAdminRoute, setIsSuperAdminRoute] = useState(
    () => window.location.pathname === '/super-admin' || window.location.hash === '#super-admin'
  );

  React.useEffect(() => {
    const checkRoute = () => {
      setIsSuperAdminRoute(
        window.location.pathname === '/super-admin' || window.location.hash === '#super-admin'
      );
    };

    window.addEventListener('popstate', checkRoute);
    window.addEventListener('hashchange', checkRoute);
    return () => {
      window.removeEventListener('popstate', checkRoute);
      window.removeEventListener('hashchange', checkRoute);
    };
  }, []);


  const { user, memberships, activeMembership, isPlatformAdmin, loading: authLoading, accessError } = useAuth();
  const agencyWorkspaceRequired = shouldOpenAgencyWorkspace({
    authenticated: Boolean(user),
    hasMembership: Boolean(activeMembership),
    platformAdmin: isPlatformAdmin,
    pathname: window.location.pathname,
    publicConsignment: new URLSearchParams(window.location.search).get('consignar') === '1',
  });
  const tenantSlug = resolvePublicTenantSlug({
    pathname: window.location.pathname,
    search: window.location.search,
  });
  const principalHomepage = isPrincipalHomepage(window.location.pathname, window.location.search);
  const legacyPublicAlias = canonicalPublicAlias(window.location.pathname, window.location.search) || canonicalPrivateAlias(window.location.pathname, window.location.search);
  React.useEffect(() => {
    if (legacyPublicAlias && !isSuperAdminRoute) window.location.replace(legacyPublicAlias + window.location.hash);
  }, [legacyPublicAlias, isSuperAdminRoute]);
  const publicPortalMembership = memberships.find(m => m.organization.slug === tenantSlug);
  const showPlatformInformation = !tenantSlug || principalHomepage;
  const publicCatalog = usePublicTenantCatalog(tenantSlug);
  const viewingAnotherAgency = Boolean(activeMembership?.organization.slug && tenantSlug && tenantSlug !== activeMembership.organization.slug);
  // Public branding must NEVER be inherited from a different signed-in tenant.
  // Only the server-scoped public catalog may supply public tenant identity.
  // A missing tenant must not inherit the JCO test agency identity.
  const fallbackCompanyName = tenantSlug ? 'Portal inmobiliario' : PUBLIC_COMMERCIAL_NAME;
  const branding: TenantBrandingState = {
    companyName: publicCatalog.brand?.companyName || fallbackCompanyName,
    softwareName: 'INMOJCO',
    publicServices: publicCatalog.brand?.publicServices || [],
    publicPage: publicCatalog.brand?.publicPage || DEFAULT_PUBLIC_PAGE,
    logoUrl: publicCatalog.brand?.logoUrl,
    primaryColor: publicCatalog.brand?.primaryColor,
    secondaryColor: publicCatalog.brand?.secondaryColor,
    phone: publicCatalog.brand?.phone,
    whatsapp: publicCatalog.brand?.whatsapp,
    email: publicCatalog.brand?.email,
    website: publicCatalog.brand?.website,
    currency: publicCatalog.brand?.currency || 'COP',
    country: publicCatalog.brand?.country || 'CO',
    locale: publicCatalog.brand?.locale || 'es-CO',
    timezone: 'America/Bogota',
  };
  const countryProfile = getCountryOption(branding.country);
  const organizationBrand = branding.companyName || fallbackCompanyName;
  const softwareBrand = tenantSlug ? (branding.softwareName || 'INMOJCO') : PUBLIC_COMMERCIAL_NAME;
  const publicCompanyName = publicCatalog.brand?.companyName || organizationBrand;
  // Never invent a phone number or create an empty tel: link.
  const publishedPhone = typeof branding.phone === 'string' &&
    /^\+?[0-9\s().-]{7,24}$/.test(branding.phone.trim()) &&
    /^\d{7,15}$/.test(branding.phone.replace(/\D/g, ''))
      ? branding.phone.trim() : null;
  const tenantPrimary = safeTenantColor(branding.primaryColor, TENANT_DEFAULT_PRIMARY);
  const tenantSecondary = safeTenantColor(branding.secondaryColor, '#F6F6F4');
  const publicTheme = Boolean(tenantSlug && publicCatalog.brand);
  const agencyCopy = agencyHeroCopy(publicCompanyName, publicCatalog.brand?.publicHeadline, publicCatalog.brand?.publicDescription, countryProfile.name);
  const publicAgencyServices = publicCatalog.brand?.publicServices || [];
  const page = publicCatalog.brand?.publicPage || DEFAULT_PUBLIC_PAGE;
  const privacyPolicyUrl = safePrivacyPolicyDocumentUrl(page.privacyPolicyUrl);
  const automaticContactEnabled = Boolean(tenantSlug && privacyPolicyUrl);
  // A missing policy disables automatic CRM intake. Only offer a manual email
  // when the agency has a valid destination, never a false 'submitted' receipt.
  const contactFallbackEmail = typeof branding.email === 'string' &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(branding.email.trim())
      ? branding.email.trim() : null;
  const agencyHeroUrl = safeBrandUrl(publicCatalog.brand?.publicHeroUrl);
  React.useEffect(() => {
    document.title = principalHomepage && publicCatalog.brand
      ? `${PUBLIC_COMMERCIAL_NAME} | ${publicCompanyName}`
      : tenantSlug && publicCatalog.brand
      ? publicCompanyName
      : tenantSlug ? 'Portal inmobiliario' : `${PUBLIC_COMMERCIAL_NAME} | Software inmobiliario`;
    // Index only the official WWW homepage and explicit tenant URLs.
    // The principal root is independent of active membership and deployment defaults.
    const canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (canonical) {
      const path = tenantSlug && !principalHomepage ? tenantPublicPath(tenantSlug) : '/';
      canonical.href = `https://www.inmojco.com${path}`;
    }
  }, [tenantSlug, publicCatalog.brand, publicCompanyName, principalHomepage]);
  const [isPrivateDashboardOpen] = useState(
    () => new URLSearchParams(window.location.search).get('billing') === 'return',
  );
  // Catalog state
  // The published catalogue comes from one scoped database RPC; never use demo inventory.
  const properties: Property[] = publicCatalog.properties;
  const [operationFilter, setOperationFilter] = useState<'Todas' | Property['operation']>('Todas');
  const [categoryFilter, setCategoryFilter] = useState<'Todas' | Property['category']>('Todas');
  const [locationFilter, setLocationFilter] = useState<CatalogLocationSelection>({ region: '', locality: '' });
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<'featured' | 'price-desc' | 'price-asc' | 'yield-desc'>('featured');

  React.useEffect(() => {
    setLocationFilter({ region: '', locality: '' });
  }, [countryProfile.code]);

  // Interactive modals & portfolio state
  const [selectedProperty, setSelectedProperty] = useState<Property | null>(null);
  const [savedPropertyIds, setSavedPropertyIds] = useState<string[]>([]);
  const [comparePropertyIds, setComparePropertyIds] = useState<string[]>([]);
  const [isPortfolioDrawerOpen, setIsPortfolioDrawerOpen] = useState(false);
  React.useEffect(() => {
    setSavedPropertyIds([]);
    setComparePropertyIds([]);
    setSelectedProperty(null);
  }, [tenantSlug]);
  const [isSubmitModalOpen, setIsSubmitModalOpen] = useState(
    () => new URLSearchParams(window.location.search).get('consignar')==='1'
  );
  const [scheduledVisitsLog, setScheduledVisitsLog] = useState<
    Array<{ code: string; title: string; name: string; date: string; modality: string }>
  >([]);

  // Academia Inmobiliaria state
  const [selectedAcademyModule, setSelectedAcademyModule] = useState<AcademyModule>(ACADEMY_MODULES[0]);
  const [enrolledModules, setEnrolledModules] = useState<string[]>([]);
  const [academyStudentName, setAcademyStudentName] = useState('');
  const [academyStudentEmail, setAcademyStudentEmail] = useState('');
  const [academyNotice, setAcademyNotice] = useState('');

  // Contact / Lead Form state
  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [contactService, setContactService] = useState('Consulta general');
  const [contactNotes, setContactNotes] = useState('');
  const [contactSubmitted, setContactSubmitted] = useState(false);
  const [contactError, setContactError] = useState('');
  const [contactConsent, setContactConsent] = useState(false);
  const [contactTrap, setContactTrap] = useState('');
  const [contactBusy, setContactBusy] = useState(false);
  // Ref lock blocks a second submit before React can render the busy state.
  const contactSubmitInFlight = React.useRef(false);
  // A stale result from agency A must never confirm a request on B (nor on
  // a second visit to A). A token changes on every tenant navigation.
  const publicInquiryView = React.useRef({ slug: tenantSlug, epoch: 0 });
  publicInquiryView.current = updatePublicInquiryView(publicInquiryView.current, tenantSlug);
  // Clear contact and visit PII BEFORE the next public tenant is painted.
  React.useLayoutEffect(() => {
    // Never carry personally identifying form fields into another agency's
    // public portal, even when a request from the previous portal is in flight.
    setContactName('');
    setContactEmail('');
    setContactPhone('');
    setContactService('Consulta general');
    setContactNotes('');
    setContactTrap('');
    setScheduledVisitsLog([]);
    setContactSubmitted(false);
    setContactConsent(false);
    setContactError('');
  }, [tenantSlug]);

  const formatMoney = (val: number, sourceCurrency?: string) => {
    const safeValue = Number.isFinite(val) ? val : 0;
    const currency = sourceCurrency || branding.currency || 'COP';
    const formatted = new Intl.NumberFormat(branding.locale || 'es-CO', {
      style: 'currency',
      currency,
      maximumFractionDigits: 0
    }).format(safeValue);

    return currency === 'COP' ? `${formatted} COP` : formatted;
  };

  const filteredProperties = useMemo(() => {
    const list = properties.filter((item) => {
      const matchesOp = operationFilter === 'Todas' || item.operation === operationFilter;
      const matchesCat = categoryFilter === 'Todas' || item.category === categoryFilter;
      const matchesLocation = matchesCatalogLocation(item, countryProfile.code, locationFilter);
      return matchesOp && matchesCat && matchesLocation && matchesCatalogSearch(item, searchQuery);
    });

    if (sortBy === 'price-desc') {
      return [...list].sort((a, b) => b.priceCOP - a.priceCOP);
    }
    if (sortBy === 'price-asc') {
      return [...list].sort((a, b) => a.priceCOP - b.priceCOP);
    }
    if (sortBy === 'yield-desc') {
      return [...list].sort((a, b) => b.rentalYieldPct - a.rentalYieldPct);
    }
    return list;
  }, [properties, operationFilter, categoryFilter, countryProfile.code, locationFilter, searchQuery, sortBy]);

  const savedProperties = useMemo(
    () => properties.filter((p) => savedPropertyIds.includes(p.id)),
    [properties, savedPropertyIds]
  );

  const comparedProperties = useMemo(
    () => properties.filter((p) => comparePropertyIds.includes(p.id)),
    [properties, comparePropertyIds]
  );

  const toggleSaveProperty = (id: string) => {
    setSavedPropertyIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleCompareProperty = (id: string) => {
    setComparePropertyIds((prev) => {
      if (prev.includes(id)) return prev.filter((item) => item !== id);
      if (prev.length >= 3) return [...prev.slice(1), id];
      return [...prev, id];
    });
  };

  const handleRequestDiagnosticFromSimulator = (summaryText: string) => {
    setContactService(tenantSlug ? 'Consulta general' : 'Diagnóstico Financiero y Patrimonial');
    setContactNotes(summaryText);
    const contactEl = document.getElementById('contacto');
    if (contactEl) {
      contactEl.scrollIntoView({ behavior: 'smooth' });
    }
  };

  const handleAcademyEnroll = (e: React.FormEvent) => {
    e.preventDefault();
    if (academyStudentName.trim().length < 3 || !academyStudentEmail.includes('@')) {
      setAcademyNotice('Ingresa tu nombre completo y un correo electrónico válido.');
      return;
    }
    if (!enrolledModules.includes(selectedAcademyModule.id)) {
      setEnrolledModules((prev) => [...prev, selectedAcademyModule.id]);
    }
    setAcademyNotice(
      `Solicitud registrada temporalmente para ${academyStudentName.trim()} en ${selectedAcademyModule.number} (${selectedAcademyModule.nextCohortDate}). No se ha enviado un correo ni confirmado un cupo; contacta a la administración para completar la inscripción.`
    );
  };

  const handleContactSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (contactBusy || contactSubmitInFlight.current) return;
    if (contactName.trim().length < 3) {
      setContactError('Por favor ingresa tu nombre completo.');
      return;
    }
    if (contactName.trim().length > 120) {
      setContactError('El nombre no puede superar 120 caracteres.');
      return;
    }
    if (contactEmail.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail.trim())) {
      setContactError('Por favor ingresa un correo electrónico válido.');
      return;
    }
    const phoneDigitCount = contactPhone.replace(/\D/g, '').length;
    if (phoneDigitCount < 7 || phoneDigitCount > 15) {
      setContactError('Ingresa un teléfono válido de 7 a 15 dígitos, con indicativo si corresponde.');
      return;
    }
    if (contactNotes.length > 2000) {
      setContactError('El mensaje no puede superar 2000 caracteres.');
      return;
    }
    if (automaticContactEnabled && !contactConsent) {
      setContactError('Autoriza el uso de tus datos para recibir respuesta de esta inmobiliaria.');
      return;
    }
    setContactError('');
    if (!automaticContactEnabled && !contactFallbackEmail) {
      setContactError(tenantSlug
        ? 'La inmobiliaria todavía no tiene un canal de contacto configurado.'
        : 'INMOJCO todavía no tiene un correo comercial configurado.');
      return;
    }
    if (!automaticContactEnabled) {
      // Without a privacy notice, disclose that the visitor must send a real
      // email themselves. Never show a successful CRM receipt.
      setContactSubmitted(true);
      return;
    }
    const submittedView = publicInquiryView.current;
    const submittedTenantSlug = tenantSlug;
    contactSubmitInFlight.current = true;
    setContactBusy(true);
    const inquiry = {
      p_slug: tenantSlug,
      p_name: contactName.trim(),
      p_email: contactEmail.trim(),
      p_phone: contactPhone.trim(),
      p_service: contactService,
      p_message: contactNotes.trim(),
      p_consent: contactConsent,
      p_trap: contactTrap,
    };
    // NEVER set this to true until the corresponding RPC exists and its
    // SQL, legacy compatibility and rollback have passed isolated QA.
    // Both Railway services currently omit this environment variable.
    const useReplaySafeCrm = import.meta.env.VITE_PUBLIC_CRM_IDEMPOTENT === 'true';
    try {
      const { data, error } = useReplaySafeCrm
        ? await supabase.rpc('submit_public_website_lead_once', {
            ...inquiry, p_request_id: await getPublicInquiryRequestId(inquiry),
          })
        : await supabase.rpc('submit_public_website_lead', inquiry);
      if (error || data !== true) {
        throw new Error('No fue posible registrar la consulta. Comprueba si llegó al CRM antes de volver a enviarla.');
      }
      // A confirmed request clears the UUID for its ORIGINAL tenant, even if
      // the visitor navigated away while the server was processing it.
      if (useReplaySafeCrm) clearPublicInquiryAttempt(submittedTenantSlug);
      if (publicInquiryView.current !== submittedView) return;
      setContactSubmitted(true);
      setContactConsent(false);
    } catch (error) {
      if (publicInquiryView.current === submittedView) {
        setContactError(error instanceof Error ? error.message : 'No fue posible enviar la consulta.');
      }
    } finally {
      contactSubmitInFlight.current = false;
      setContactBusy(false);
    }
  };

  // G29: recovery callback must render before the private workspace and
  // SuperAdmin route. A verified Supabase session, not a tenant role, governs
  // password updates on this isolated screen.
  if (isPasswordResetPath(window.location.pathname)) {
    return <PasswordResetPage />;
  }

  if (isSuperAdminRoute) {
    return <React.Suspense fallback={<p role="status" className="p-6">Cargando administración…</p>}><SuperAdminModule /></React.Suspense>;
  }

  if (legacyPublicAlias) return <main role="status" className="p-6">Abriendo la dirección de la inmobiliaria…</main>;

  // Authentication hydration is checked before rendering the central storefront:
  // a returning agency user must not briefly see another brand or sample stock.
  if (authLoading) {
    return <main role="status" className="min-h-screen grid place-items-center bg-stone-100 p-8 text-slate-800">
      Verificando el acceso a tu inmobiliaria…
    </main>;
  }

  const explicitlyPublic = isPublicStorefrontPath(window.location.pathname) &&
    new URLSearchParams(window.location.search).get('billing') !== 'return';
  if (user && (activeMembership || isPlatformAdmin) && !explicitlyPublic &&
      (isPrivateDashboardOpen || agencyWorkspaceRequired)) {
    return <React.Suspense fallback={<p role="status" className="p-6">Cargando panel…</p>}>
      <PrivateDashboard
        key={activeMembership?.organization.id ?? 'platform-no-tenant'}
        onClose={() => window.location.assign(tenantPublicPath(activeMembership?.organization.slug || ''))}
      />
    </React.Suspense>;
  }

  // A missing/expired session must never be stranded behind a public
  // catalog error, particularly after returning from the billing provider.
  // This is a sign-in screen, not an authorization bypass.
  const recoveryState = privateEntryRecovery({
    pathname: window.location.pathname,
    search: window.location.search,
    authenticated: Boolean(user),
    authorized: Boolean(activeMembership || isPlatformAdmin),
  });
  if (recoveryState) {
    return <main className="grid min-h-screen place-items-center bg-stone-100 p-6 text-slate-800">
      <section className="w-full max-w-lg space-y-5 rounded-2xl border border-stone-200 bg-white p-8 text-center shadow-sm">
        <h1 className="text-2xl font-semibold">
          {recoveryState === 'sign-in' ? 'Accede a tu panel INMOJCO' : 'Acceso privado no autorizado'}
        </h1>
        <p className="text-sm text-slate-600">
          {recoveryState === 'sign-in'
            ? 'Inicia sesión para continuar al panel. Tu licencia y tus datos se conservarán.'
            : 'La sesión está iniciada, pero no se ha podido confirmar una inmobiliaria autorizada. Actualiza el acceso o selecciona tu inmobiliaria.'}
        </p>
        {accessError && <p role="alert" className="text-sm text-red-700">{accessError}</p>}
        {user && recoveryState === 'restore-membership' && memberships.length > 0 && (
          <nav aria-label="Tus inmobiliarias autorizadas" className="space-y-2">
            <p className="text-sm font-semibold">Ingresa por la dirección de tu inmobiliaria:</p>
            {memberships.map(m => (
              <a key={m.organization.id} href={tenantPrivatePath(m.organization.slug)}
                className="block rounded-lg border border-slate-300 p-3 text-sm font-semibold hover:bg-slate-50">
                {m.organization.name}
              </a>
            ))}
          </nav>
        )}
        <div className="flex justify-center"><AuthAccessButton showIdentity={false} /></div>
        <a href="/" className="inline-block text-sm font-medium text-slate-700 underline underline-offset-4">
          Volver a la portada
        </a>
      </section>
    </main>;
  }

  if ((window.location.pathname !== '/' && !isPrivateWorkspacePath(window.location.pathname) ||
       new URLSearchParams(window.location.search).has('inmobiliaria')) && !tenantSlug) {
    return <main role="alert" className="grid min-h-screen place-items-center bg-stone-100 p-6 text-slate-800">
      La dirección pública de esta inmobiliaria no es válida.
    </main>;
  }
  // A suspended or unknown tenant must never show another agency's brand.
  // Catalog availability must not prevent authorized users from signing in.
  if (tenantSlug && (!publicCatalog.brand || publicCatalog.loading)) {
    return <main role="status" className="grid min-h-screen place-items-center bg-stone-100 p-6 text-slate-800">
      <div className="max-w-lg space-y-5 text-center">
        <p>{publicCatalog.loading ? 'Cargando sitio de la inmobiliaria…' :
          publicCatalog.error || 'El sitio de esta inmobiliaria no está disponible.'}</p>
        {!publicCatalog.loading && <div className="flex flex-wrap items-center justify-center gap-3">
          <a href={tenantPrivatePath(tenantSlug)} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold">
            Ir al panel privado
          </a>
        </div>}
      </div>
    </main>;
  }

  return (
    <div id="inicio" className="min-h-screen flex flex-col bg-[#F6F6F4] text-slate-900" data-tenant-theme={publicTheme ? tenantSlug : undefined} style={{ '--tenant-primary': tenantPrimary, backgroundColor:publicTheme ? tenantSecondary : undefined } as React.CSSProperties}>
      {/* 2. TOP BAR CONTRACT: Strictly 1 row, 3 zones (Brand Wordmark — 5 Nav Links — Primary Actions) */}
      <header className="sticky top-0 z-40 bg-[#F6F6F4]/95 backdrop-blur-md border-b border-stone-200/90" style={publicTheme ? {backgroundColor:tenantSecondary,borderBottomColor:tenantPrimary}:undefined}>
        <div className="mx-auto flex min-h-16 max-w-[1500px] flex-wrap items-center justify-between gap-3 px-4 py-2 lg:flex-nowrap lg:px-6">
          {/* Zone 1: Single text element wordmark */}
          <a
            href="#inicio"
            className="flex min-w-0 max-w-full items-center gap-2 font-display text-lg font-bold tracking-tight text-slate-900 sm:text-xl lg:max-w-[34%] xl:max-w-[38%]"
            title={publicCompanyName}
          >
            {publicCatalog.brand?.logoUrl && safeBrandUrl(publicCatalog.brand.logoUrl) && (
              <img src={safeBrandUrl(publicCatalog.brand.logoUrl) || ''} alt={`Logo de ${publicCompanyName}`}
                className="h-9 max-w-16 shrink-0 object-contain" />
            )}
            <span className="min-w-0 truncate" style={publicTheme?{color:tenantPrimary}:undefined}>{publicCatalog.brand ? publicCompanyName : softwareBrand}</span>
          </a>

          {/* Zone 2: 5 clean text navigation links */}
          <nav
            aria-label="Navegación principal"
            className="hidden min-w-0 items-center gap-4 text-sm font-medium text-slate-700 xl:flex 2xl:gap-7"
          >
            {(!tenantSlug || page.showCatalog) && <a
              href="#catalogo"
              className="hover:text-slate-950 hover:underline underline-offset-4 transition-colors whitespace-nowrap"
            >
              Catálogo
            </a>}
            {(!tenantSlug || page.showServices) && <a
              href="#servicios"
              className="hover:text-slate-950 hover:underline underline-offset-4 transition-colors whitespace-nowrap"
            >
              Servicios
            </a>}
            {(!tenantSlug || page.showCalculator) && <a
              href="#calculadora"
              className="hover:text-slate-950 hover:underline underline-offset-4 transition-colors whitespace-nowrap"
            >
              Calculadora
            </a>}
            {showPlatformInformation && <a
              href="#inmobilearning"
              className="hover:text-slate-950 hover:underline underline-offset-4 transition-colors whitespace-nowrap"
            >
              Academia Inmobiliaria
            </a>}
            {(!tenantSlug || page.showContact) && <a
              href="#contacto"
              className="hover:text-slate-950 hover:underline underline-offset-4 transition-colors whitespace-nowrap"
            >
              Contacto
            </a>}
          </nav>

          {/* Zone 3: 2 primary actions */}
          <div className="flex w-full min-w-0 max-w-full flex-wrap items-center justify-start gap-2 sm:w-auto sm:justify-end sm:shrink-0">
            <button
              type="button"
              onClick={() => setIsPortfolioDrawerOpen(true)}
              className="px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-stone-300 rounded-lg hover:border-slate-900 transition-colors whitespace-nowrap font-mono-tabular"
            >
              Portafolio ({savedPropertyIds.length})
            </button>
            <button
              type="button"
              onClick={() => setIsSubmitModalOpen(true)}
              className="px-4 py-2 text-xs font-medium text-white bg-[var(--tenant-primary)] hover:brightness-110 rounded-lg transition-colors whitespace-nowrap"
            >
              Consignar Propiedad
            </button>
            {tenantSlug && (!user || publicPortalMembership) && (
              <a href={tenantPrivatePath(tenantSlug)}
                className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
                aria-label={user ? (publicPortalMembership?.roles.length===1 && publicPortalMembership.roles[0]?.key==='CLIENT' ? 'Abrir mi portal privado' : 'Abrir panel de esta inmobiliaria') : 'Acceso a esta inmobiliaria'}>
                {user ? (publicPortalMembership?.roles.length===1 && publicPortalMembership.roles[0]?.key==='CLIENT' ? 'Mi portal' : 'Panel') : 'Acceso'}
              </a>
            )}
            {viewingAnotherAgency && (
              <a href={tenantPublicPath(activeMembership?.organization.slug || '')}
                className="rounded-lg border border-[var(--tenant-primary)] px-3 py-2 text-xs font-semibold text-[var(--tenant-primary)]"
                title="Abrir el portal público de la inmobiliaria seleccionada en tu sesión">
                Mi inmobiliaria
              </a>
            )}
            {user && isPlatformAdmin && (
              <a href="/super-admin" className="rounded-lg border border-slate-900 px-3 py-2 text-xs font-semibold text-slate-900">Administración central</a>
            )}
            {(user || !tenantSlug) && <AuthAccessButton showIdentity={false} />}
          </div>
        </div>
        <nav aria-label="Navegación móvil" className="flex gap-5 overflow-x-auto border-t border-stone-200 px-4 py-2 text-sm font-medium text-slate-700 xl:hidden">
          {(!tenantSlug || page.showCatalog) && <a href="#catalogo" className="whitespace-nowrap">Catálogo</a>}
          {(!tenantSlug || page.showServices) && <a href="#servicios" className="whitespace-nowrap">Servicios</a>}
          {(!tenantSlug || page.showCalculator) && <a href="#calculadora" className="whitespace-nowrap">Calculadora</a>}
          {(!tenantSlug || page.showContact) && <a href="#contacto" className="whitespace-nowrap">Contacto</a>}
          {showPlatformInformation && <a href="#inmobilearning" className="whitespace-nowrap">Academia</a>}
        </nav>
      </header>

      <main className="flex-1">
        {/* HERO SECTION: Single dominant 16:9 architectural focal carrier */}
        <section className="relative overflow-hidden bg-slate-950 text-white"
          style={publicTheme ? { backgroundColor: tenantPrimary } : undefined}>
          <div className="absolute inset-0">
            {(!tenantSlug || agencyHeroUrl) && (
              <ResilientImage
                src={agencyHeroUrl || HERO_IMAGE}
                alt={agencyHeroUrl ? `Portada de ${publicCompanyName}` : 'Imagen principal de la plataforma'}
                className="h-full w-full object-cover opacity-65"
              />
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/65 to-slate-950/30" style={publicTheme ? {background:`linear-gradient(to top, ${tenantPrimary}, ${tenantPrimary}b3, ${tenantPrimary}4d)`}:undefined} />
          </div>

          <div className="relative max-w-[1200px] mx-auto px-6 pt-20 pb-16 md:pt-28 md:pb-24">
            <div className="max-w-3xl space-y-6">
              {/* Unboxed regional & heritage metadata with typographic separators */}
              <p className="text-xs md:text-sm font-medium text-stone-300 tracking-wide">
                {tenantSlug ? (page.introLabel || countryProfile.name + ' · Portal inmobiliario') : countryProfile.name + ' · Gestión inmobiliaria especializada · Plataforma profesional'}
              </p>

              <h1 className="text-4xl sm:text-5xl md:text-6xl font-display font-semibold tracking-tight leading-[1.08] text-white balance-text">
                {tenantSlug ? agencyCopy.title : 'Comercialización, Administración Integral y Blindaje Inmobiliario.'}
              </h1>

              <p className="text-base md:text-lg text-stone-200 max-w-2xl leading-relaxed font-normal">
                {tenantSlug ? agencyCopy.description : `Gestionamos tu patrimonio inmobiliario en ${countryProfile.name} mediante procesos comerciales, administrativos y documentales centralizados en una sola plataforma.`}
              </p>

              {/* Genuine portfolio count; no invented agency track record or indicators. */}
              {tenantSlug && page.showCatalog && (
                <div className="border-y border-white/15 py-4">
                  <p className="text-3xl font-semibold">{properties.length}</p>
                  <p className="text-sm text-stone-300">{publicCatalog.complete ? 'Inmuebles publicados' : 'Inmuebles cargados (catálogo aún en verificación)'} por {publicCompanyName}</p>
                </div>
              )}
            </div>

            {/* Direct Interactive Search & Filter Console anchored at base of Hero */}
            {(!tenantSlug || page.showCatalog) && <div className="mt-10 bg-white text-slate-900 p-4 md:p-5 rounded-xl border border-stone-200 shadow-xl">
              <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
                {/* Search input */}
                <div className="md:col-span-3 relative">
                  <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Buscar por barrio, ciudad, código o acabado…"
                    aria-label="Buscar propiedades"
                    className="w-full pl-10 pr-3 py-2.5 bg-[#F6F6F4] border border-stone-200 rounded-lg text-xs text-slate-900 placeholder:text-stone-500 focus:outline-none focus:border-[var(--tenant-primary)]"
                  />
                </div>

                {/* Operation Segmented Buttons */}
                <div className="md:col-span-3 flex items-center bg-[#F6F6F4] p-1 rounded-lg border border-stone-200">
                  {(['Todas', 'Venta', 'Renta', 'Administración'] as const).map((op) => (
                    <button
                      key={op}
                      type="button"
                      onClick={() => setOperationFilter(op)}
                      className={`flex-1 py-1.5 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap truncate ${
                        operationFilter === op
                          ? 'bg-[var(--tenant-primary)] text-white shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {op}
                    </button>
                  ))}
                </div>

                <CatalogLocationFilter countryCode={countryProfile.code} value={locationFilter} onChange={setLocationFilter} />

                {/* Jump to Catalog CTA */}
                <div className="md:col-span-2">
                  <a
                    href="#catalogo"
                    className="w-full py-2.5 px-4 bg-[var(--tenant-primary)] hover:brightness-110 text-white text-xs font-medium rounded-lg transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap"
                  >
                    <span>Ver ({filteredProperties.length}{publicCatalog.loadingMore ? '+' : ''})</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </a>
                </div>
              </div>
              {countryProfile.code === 'CO' && (
                <p className="mt-3 text-[10px] text-stone-500">
                  Ubicaciones: <a href="https://www.datos.gov.co/Mapas-Nacionales/DIVIPOLA-C-digos-municipios/gdxc-w37w" target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">DANE · DIVIPOLA</a> · <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">CC BY-SA 4.0</a>
                </p>
              )}
            </div>}
          </div>
        </section>

        {/* SECTION 1: FEATURED PROPERTY CATALOG & COMPARISON MATRIX */}
        {(!tenantSlug || page.showCatalog) && <section id="catalogo" className="py-20 max-w-[1200px] mx-auto px-6">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10">
            <div>
              <p className="text-xs font-medium text-stone-500 tracking-wide mb-2">
                Inventario inmobiliario · {countryProfile.name}
              </p>
              <h2 className="text-3xl md:text-4xl font-semibold text-slate-900 tracking-tight balance-text">
                {tenantSlug ? (page.catalogTitle || 'Propiedades en Venta, Renta y Administración') : 'Propiedades en Venta, Renta y Administración'}
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {/* Category filter buttons */}
              <div className="inline-flex max-w-full min-w-0 flex-wrap items-center gap-1 p-1 bg-stone-200/70 rounded-lg sm:flex-nowrap sm:gap-0">
                {(['Todas', 'Residencial', 'Departamento', 'Comercial y Terreno'] as const).map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategoryFilter(cat)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      categoryFilter === cat
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {cat === 'Comercial y Terreno' ? 'Comercial' : cat}
                  </button>
                ))}
              </div>

              {/* Sort dropdown */}
              <div className="flex items-center gap-1.5 bg-white border border-stone-200 rounded-lg px-3 py-1.5">
                <SlidersHorizontal className="w-3.5 h-3.5 text-stone-500" />
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
                  aria-label="Ordenar propiedades"
                  className="text-xs font-medium text-slate-700 bg-transparent focus:outline-none"
                >
                  <option value="featured">Orden: Destacadas</option>
                  <option value="price-desc">Precio: Mayor a Menor</option>
                  <option value="price-asc">Precio: Menor a Mayor</option>
                  <option value="yield-desc">Mayor rentabilidad (tasa de capitalización)</option>
                </select>
              </div>
            </div>
          </div>

          {tenantSlug && (publicCatalog.loadingMore || publicCatalog.error) && (
            <p role="status" className="mb-6 rounded-lg border border-stone-200 bg-stone-50 px-4 py-3 text-sm text-slate-700">
              {publicCatalog.loadingMore
                ? `Cargando inventario completo de ${publicCompanyName}: ${properties.length} inmuebles revisados. Los filtros se actualizarán al terminar.`
                : publicCatalog.error}
            </p>
          )}

          {/* Side-by-Side Comparison Bar & Table when properties are selected for comparison */}
          {comparedProperties.length > 0 && (
            <div className="mb-10 bg-white border border-stone-300 rounded-xl p-6">
              <div className="flex items-center justify-between pb-4 mb-4 border-b border-stone-200">
                <div>
                  <h3 className="text-base font-semibold text-slate-900">
                    Matriz Comparativa de Inversión ({comparedProperties.length}/3 seleccionadas)
                  </h3>
                  <p className="text-xs text-stone-500">
                    Comparación técnica de superficie, precio por metro cuadrado y rendimiento anual estimado.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setComparePropertyIds([])}
                  className="text-xs font-medium text-slate-600 hover:text-slate-900 underline"
                >
                  Limpiar comparador
                </button>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-stone-200 text-stone-500">
                      <th className="py-2.5 pr-4 font-medium">Propiedad / Clave</th>
                      <th className="py-2.5 px-4 font-medium">Zona</th>
                      <th className="py-2.5 px-4 font-medium">Operación</th>
                      <th className="py-2.5 px-4 font-medium">Valor Lista</th>
                      <th className="py-2.5 px-4 font-medium">Renta Est. / Mes</th>
                      <th className="py-2.5 px-4 font-medium">Superficie (T / C)</th>
                      <th className="py-2.5 px-4 font-medium">Precio / m²</th>
                      <th className="py-2.5 pl-4 font-medium">Plusvalía / CAP</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-200/80">
                    {comparedProperties.map((cp) => (
                      <tr key={cp.id} className="hover:bg-stone-50">
                        <td className="py-3 pr-4 font-medium text-slate-900">
                          <span className="font-mono-tabular text-[var(--tenant-primary)] mr-1.5">{cp.code}</span>
                          {cp.title}
                        </td>
                        <td className="py-3 px-4 text-slate-600">{cp.neighborhood}</td>
                        <td className="py-3 px-4 text-slate-700">{cp.operation}</td>
                        <td className="py-3 px-4 font-mono-tabular font-semibold text-slate-900">
                          {formatMoney(cp.priceCOP)}
                        </td>
                        <td className="py-3 px-4 font-mono-tabular text-slate-700">
                          {formatMoney(cp.monthlyRentEstimationCOP)}
                        </td>
                        <td className="py-3 px-4 font-mono-tabular text-slate-700">
                          {cp.landAreaM2} m² / {cp.constructionAreaM2} m²
                        </td>
                        <td className="py-3 px-4 font-mono-tabular text-slate-700">
                          {formatMoney(Math.round(cp.priceCOP / cp.constructionAreaM2))}
                        </td>
                        <td className="py-3 pl-4 font-mono-tabular font-semibold text-[#14532D]">
                          +{cp.annualAppreciationPct}% · CAP {cp.rentalYieldPct}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 3-Column Property Grid */}
          {filteredProperties.length === 0 ? (
            <div className="bg-white border border-stone-200 rounded-xl p-12 text-center space-y-4">
              <p className="text-base font-medium text-slate-900">
                No se encontraron propiedades con los filtros seleccionados.
              </p>
              <p className="text-xs text-stone-500 max-w-md mx-auto">
                {publicCatalog.loading || publicCatalog.loadingMore ? 'Consultando inventario completo…' : publicCatalog.error || 'Esta inmobiliaria aún no tiene inmuebles publicados con esos criterios.'}
              </p>
              <button
                type="button"
                onClick={() => {
                  setOperationFilter('Todas');
                  setCategoryFilter('Todas');
                  setLocationFilter({ region: '', locality: '' });
                  setSearchQuery('');
                }}
                className="px-4 py-2 bg-[var(--tenant-primary)] text-white text-xs font-medium rounded-lg"
              >
                Mostrar todas las propiedades ({properties.length})
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
              {filteredProperties.map((property) => {
                const isSaved = savedPropertyIds.includes(property.id);
                const isCompared = comparePropertyIds.includes(property.id);

                return (
                  <article
                    key={property.id}
                    className="group bg-white border border-stone-200/90 rounded-xl overflow-hidden flex flex-col justify-between transition-transform duration-150 hover:-translate-y-0.5"
                  >
                    <div>
                      {/* 4:3 Property Imagery */}
                      <div
                        onClick={() => setSelectedProperty(property)}
                        className="relative aspect-4/3 w-full bg-stone-100 overflow-hidden cursor-pointer"
                      >
                        <ResilientImage
                          src={property.image}
                          alt={property.title}
                          className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/55 via-transparent to-transparent" />
                        <div className="absolute bottom-3 left-4 right-4 flex items-baseline justify-between text-white">
                          <span className="text-xs font-medium tracking-wide">
                            {property.operation} · {property.category}
                          </span>
                          <span className="text-xs font-mono-tabular text-stone-200">
                            {property.code}
                          </span>
                        </div>
                      </div>

                      {/* Card Body: Zero-Pill Unboxed Metadata */}
                      <div className="p-6 space-y-3">
                        <div className="flex items-center gap-1.5 text-xs text-stone-500">
                          <span>{property.neighborhood}</span>
                          <span aria-hidden="true">·</span>
                          <span>{property.municipality}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-tabular text-[#14532D] font-medium">
                            {property.annualAppreciationPct > 0 ? `+${property.annualAppreciationPct}% plusvalía` : ''}
                          </span>
                        </div>

                        <h3 className="text-lg font-semibold text-slate-900 leading-snug">
                          <button
                            type="button"
                            onClick={() => setSelectedProperty(property)}
                            className="text-left hover:text-[var(--tenant-primary)] transition-colors"
                          >
                            {property.title}
                          </button>
                        </h3>

                        {/* Price in Tabular Numerals */}
                        <div className="pt-1">
                          <p className="text-xl font-semibold text-slate-900 font-mono-tabular">
                            {property.operation === 'Renta'
                              ? `${formatMoney(property.monthlyRentEstimationCOP, property.currency)} / mes`
                              : formatMoney(property.priceCOP, property.currency)}
                          </p>
                          <p className="text-xs text-stone-500 font-mono-tabular mt-0.5">
                            {property.operation === 'Renta'
                              ? (property.maintenanceFeeCOP ? `Administración: ${formatMoney(property.maintenanceFeeCOP, property.currency)}` : 'Solicita los detalles a la inmobiliaria')
                              : (property.rentalYieldPct > 0 ? `Rentabilidad estimada: ${property.rentalYieldPct}%` : 'Precio publicado por la inmobiliaria')}
                          </p>
                        </div>

                        {/* Unboxed Technical Specs */}
                        <div className="pt-3 border-t border-stone-200/80 flex items-center justify-between text-xs text-slate-600 font-mono-tabular">
                          <span>{property.landAreaM2} m² T</span>
                          <span aria-hidden="true">·</span>
                          <span>{property.constructionAreaM2} m² C</span>
                          <span aria-hidden="true">·</span>
                          <span>{property.bedrooms} Rec</span>
                          <span aria-hidden="true">·</span>
                          <span>{property.bathrooms} Baños</span>
                        </div>
                      </div>
                    </div>

                    {/* Card Actions */}
                    <div className="px-6 pb-6 pt-2 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedProperty(property)}
                        className="flex-1 py-2.5 px-3 bg-[var(--tenant-primary)] hover:brightness-110 text-white text-xs font-medium rounded-lg transition-colors whitespace-nowrap"
                      >
                        Ver Expediente y Cita
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleCompareProperty(property.id)}
                        title="Comparar propiedad"
                        className={`p-2.5 rounded-lg border transition-colors ${
                          isCompared
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-600 border-stone-200 hover:border-slate-900'
                        }`}
                        aria-label="Comparar propiedad"
                      >
                        <Scale className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleSaveProperty(property.id)}
                        title="Guardar en portafolio"
                        className={`p-2.5 rounded-lg border transition-colors ${
                          isSaved
                            ? 'bg-[#14532D] text-white border-[#14532D]'
                            : 'bg-white text-slate-600 border-stone-200 hover:border-slate-900'
                        }`}
                        aria-label="Guardar en portafolio"
                      >
                        <Bookmark className="w-4 h-4" />
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>}

        {/* Tenant offerings are per-agency: no global testimonials, guarantees or marketing claims. */}
        {tenantSlug ? (page.showServices ? (
          <section id="servicios" className="border-t border-stone-200/90 bg-[#F2F2EE] py-20" style={publicTheme?{backgroundColor:tenantSecondary,borderTopColor:tenantPrimary}:undefined}>
            <div className="mx-auto max-w-[1200px] space-y-10 px-6">
              <div className="max-w-3xl">
                <p className="mb-2 text-xs font-medium tracking-wide text-stone-500">Atención comercial · {publicCompanyName}</p>
                <h2 className="text-3xl font-semibold text-slate-900 md:text-4xl">{page.servicesTitle || 'Servicios de ' + publicCompanyName}</h2>
                <p className="mt-3 text-sm text-slate-600">{page.servicesDescription}</p>
              </div>
              {publicAgencyServices.length ? (
                <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
                  {publicAgencyServices.map((service, index) => (
                    <article key={`${index}-${service.title}`} className="flex flex-col justify-between rounded-xl border border-stone-200 bg-white p-7">
                      <div>
                        <p className="text-xs font-semibold text-[var(--tenant-primary)]">{String(index + 1).padStart(2, '0')}.</p>
                        <h3 className="mt-3 text-xl font-semibold text-slate-900">{service.title}</h3>
                        <p className="mt-3 text-sm leading-relaxed text-slate-600">{service.description}</p>
                      </div>
                      {page.showContact && <a href="#contacto" onClick={() => setContactService(service.title)}
                        className="mt-7 inline-flex items-center gap-2 border-t border-stone-100 pt-4 text-sm font-semibold text-[var(--tenant-primary)]">
                        Consultar este servicio <ArrowRight className="h-4 w-4" />
                      </a>}
                    </article>
                  ))}
                </div>
              ) : (
                <div className="rounded-xl border border-stone-200 bg-white p-8 text-sm text-slate-600">
                  {AGENCY_SERVICE_PROMPT} {page.showContact && <a href="#contacto" className="font-semibold underline">Consultar a {publicCompanyName}</a>}
                </div>
              )}
            </div>
          </section>
        ) : null) : (
        <section id="servicios" className="py-20 border-t border-stone-200/90 bg-[#F2F2EE]">
          <div className="max-w-[1200px] mx-auto px-6 space-y-20">
            {/* Part A: Asymmetric Numbered Service Architecture */}
            <div>
              <div className="max-w-2xl mb-12">
                <p className="text-xs font-medium text-stone-500 tracking-wide mb-2">
                  Arquitectura de Servicios · Soluciones Inmobiliarias Integrales
                </p>
                <h2 className="text-3xl md:text-4xl font-semibold text-slate-900 tracking-tight balance-text">
                  Gestión inmobiliaria de principio a fin en {countryProfile.name}
                </h2>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {/* Marquee Capability 01 (col-span-2) */}
                <div className="lg:col-span-2 bg-white border border-stone-200/90 rounded-xl p-8 flex flex-col justify-between">
                  <div className="space-y-4">
                    <p className="text-xs font-mono-tabular font-semibold text-[var(--tenant-primary)]">
                      01. Administración Integral de Inmuebles y Arrendamiento Seguro
                    </p>
                    <h3 className="text-2xl font-semibold text-slate-900 balance-text">
                      Cobranza garantizada, investigación jurídica de inquilinos y cero desgaste operativo para el propietario.
                    </h3>
                    <p className="text-sm text-slate-600 leading-relaxed max-w-2xl">
                      Nos hacemos cargo de la relación completa con el arrendatario: validación jurídica, identidad y capacidad de pago, contratos y soportes documentales con mecanismos de solución de controversias aplicables en {countryProfile.name}, cobro puntual, pago de predial, cuotas de administración y supervisión física semestral.
                    </p>
                  </div>
                  <div className="pt-6 mt-6 border-t border-stone-200/80 flex flex-wrap items-center justify-between gap-4 text-xs text-stone-600">
                    <span>Cobertura: residencial, corporativa y comercial</span>
                    <a
                      href="#calculadora"
                      className="font-semibold text-[var(--tenant-primary)] hover:underline flex items-center gap-1"
                    >
                      <span>Calcular rendimiento de mi renta</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </a>
                  </div>
                </div>

                {/* Capability 02 (col-span-1) */}
                <div className="bg-white border border-stone-200/90 rounded-xl p-8 flex flex-col justify-between">
                  <div className="space-y-4">
                    <p className="text-xs font-mono-tabular font-semibold text-[var(--tenant-primary)]">
                      02. Promoción y Compraventa Notarial
                    </p>
                    <h3 className="text-xl font-semibold text-slate-900">
                      Comercialización estratégica en Lamudi, Casas y Terrenos y Red Privada.
                    </h3>
                    <p className="text-sm text-slate-600 leading-relaxed">
                      Valuación comercial real por m², fotografía arquitectónica, filtrado de compradores con liquidez o crédito preaprobado y acompañamiento hasta firma de escritura y entrega física.
                    </p>
                  </div>
                  <div className="pt-6 mt-6 border-t border-stone-200/80 text-xs text-stone-500 font-mono-tabular">
                    Tiempo promedio de venta: 34 a 60 días
                  </div>
                </div>

                {/* Capability 03 (col-span-1) */}
                <div className="bg-white border border-stone-200/90 rounded-xl p-8 flex flex-col justify-between">
                  <div className="space-y-4">
                    <p className="text-xs font-mono-tabular font-semibold text-[var(--tenant-primary)]">
                      03. Dictaminación Jurídica y Fiscal
                    </p>
                    <h3 className="text-xl font-semibold text-slate-900">
                      Certeza documental antes de comprometer tu patrimonio.
                    </h3>
                    <p className="text-sm text-slate-600 leading-relaxed">
                      Auditoría de libertad de gravamen, régimen en condominio, cálculo de exención o deducción de ISR por enajenación de bienes y coordinación directa con notarías y oficinas de registro según la operación.
                    </p>
                  </div>
                  <div className="pt-6 mt-6 border-t border-stone-200/80 text-xs text-stone-500 font-mono-tabular">
                    100% operaciones con expediente auditado
                  </div>
                </div>

                {/* Capability 04 (col-span-2) */}
                <div className="lg:col-span-2 bg-white border border-stone-200/90 rounded-xl p-8 flex flex-col justify-between">
                  <div className="space-y-4">
                    <p className="text-xs font-mono-tabular font-semibold text-[#14532D]">
                      04. Conservación Patrimonial, Mantenimiento y Domótica Residencial
                    </p>
                    <h3 className="text-2xl font-semibold text-slate-900 balance-text">
                      Cuadrillas propias para incrementar el valor de renta y venta de tu propiedad.
                    </h3>
                    <p className="text-sm text-slate-600 leading-relaxed max-w-2xl">
                      A diferencia de una agencia tradicional, {organizationBrand} puede centralizar la gestión de mantenimiento, pintura, climatización, persianas, seguridad y domótica mediante personal propio o proveedores contratados por la inmobiliaria.
                    </p>
                  </div>
                  <div className="pt-6 mt-6 border-t border-stone-200/80 flex flex-wrap items-center justify-between gap-4 text-xs text-stone-600">
                    <span>Impermeabilización · Pintura · Aire Acondicionado · Persianas · Domótica</span>
                    <a
                      href="#contacto"
                      onClick={() => setContactService('Cotización de Mantenimiento, Persianas o Domótica')}
                      className="font-semibold text-[#14532D] hover:underline flex items-center gap-1"
                    >
                      <span>Solicitar levantamiento técnico</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </a>
                  </div>
                </div>
              </div>
            </div>

            {/* Part B: Claim-to-Proof Adjacency — Quantified Case Studies & Attributable Testimonials */}
            <div>
              <div className="max-w-2xl mb-10">
                <p className="text-xs font-medium text-stone-500 tracking-wide mb-2">
                  Evidencia de gestión · Resultados inmobiliarios
                </p>
                <h2 className="text-2xl md:text-3xl font-semibold text-slate-900 tracking-tight balance-text">
                  Casos de Éxito y Testimonios Patrimoniales
                </h2>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {CASE_STUDIES.map((cs) => (
                  <article
                    key={cs.id}
                    className="bg-white border border-stone-200/90 rounded-xl p-6 flex flex-col justify-between space-y-5"
                  >
                    <div className="space-y-3">
                      <div className="text-xs text-stone-500">
                        <span>{cs.neighborhood}</span>
                        <span className="mx-1.5" aria-hidden="true">·</span>
                        <span className="font-mono-tabular">{cs.timeframe}</span>
                      </div>

                      <p className="text-xs font-medium text-[var(--tenant-primary)]">{cs.serviceApplied}</p>

                      <h3 className="text-lg font-semibold text-slate-900 font-mono-tabular leading-snug">
                        {cs.metricHeadline}
                      </h3>

                      <div className="space-y-2 pt-2 text-xs text-slate-600 leading-relaxed">
                        <p>
                          <strong className="text-slate-900">Situación inicial:</strong> {cs.beforeState}
                        </p>
                        <p>
                          <strong className="text-slate-900">Intervención {organizationBrand}:</strong> {cs.intervention}
                        </p>
                        <p>
                          <strong className="text-[#14532D]">Resultado:</strong> {cs.outcome}
                        </p>
                      </div>
                    </div>

                    <footer className="pt-4 border-t border-stone-200/80">
                      <p className="text-xs font-semibold text-slate-900">{cs.clientName}</p>
                      <p className="text-xs text-stone-500">
                        {cs.clientRole} · {cs.organization}
                      </p>
                    </footer>
                  </article>
                ))}
              </div>
            </div>
          </div>
        </section>

        )}

        {/* SECTION 3: INTERACTIVE PATRIMONIAL & RENTAL ADMINISTRATION SIMULATOR */}
        {(!tenantSlug || page.showCalculator) && <PatrimonialSimulator branding={branding} allowInquiry={!tenantSlug || page.showContact} key={tenantSlug || "public"} properties={publicCatalog.properties} catalogComplete={publicCatalog.complete && !publicCatalog.error} onRequestDiagnostic={handleRequestDiagnosticFromSimulator} />}

        {/* SECTION 4: JCO INMOBILEARNING (EXCLUSIVE REAL ESTATE ACADEMY) */}
        {showPlatformInformation && <section id="inmobilearning" className="py-20 border-t border-stone-200/90 bg-[var(--tenant-primary)] text-white">
          <div className="max-w-[1200px] mx-auto px-6">
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-12">
              <div className="max-w-2xl">
                <p className="text-xs font-medium text-stone-300 tracking-wide mb-2">
                  División Académica Exclusiva · Capacitación inmobiliaria en {countryProfile.name}
                </p>
                <h2 className="text-3xl md:text-4xl font-display font-semibold tracking-tight text-white balance-text">
                  Academia Inmobiliaria: Formación Jurídica, Comercial y Patrimonial
                </h2>
              </div>
              <p className="text-sm text-stone-300 max-w-md">
                Más de 18 años de experiencia práctica en el mercado inmobiliario colombiano condensados en módulos ejecutivos para asesores, propietarios e inversionistas.
              </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              {/* Left 5 Cols: Module Selector List */}
              <div className="lg:col-span-5 space-y-3">
                {ACADEMY_MODULES.map((mod) => {
                  const isSelected = selectedAcademyModule.id === mod.id;
                  const isEnrolled = enrolledModules.includes(mod.id);

                  return (
                    <button
                      key={mod.id}
                      type="button"
                      onClick={() => {
                        setSelectedAcademyModule(mod);
                        setAcademyNotice('');
                      }}
                      className={`w-full text-left p-5 rounded-xl border transition-colors ${
                        isSelected
                          ? 'bg-white text-slate-900 border-white'
                          : 'bg-[#163859]/60 text-stone-200 border-white/15 hover:border-white/35'
                      }`}
                    >
                      <div className="flex items-center justify-between text-xs mb-1.5 font-mono-tabular">
                        <span className={isSelected ? 'text-[var(--tenant-primary)] font-semibold' : 'text-stone-300'}>
                          {mod.number} · {mod.durationHours} horas · {mod.modality}
                        </span>
                        <span className="font-semibold">
                          {isEnrolled ? 'Inscrito' : formatMoney(mod.priceCOP)}
                        </span>
                      </div>
                      <h3 className="text-base font-semibold leading-snug">{mod.title}</h3>
                      <p
                        className={`text-xs mt-1.5 ${
                          isSelected ? 'text-stone-600' : 'text-stone-300'
                        }`}
                      >
                        Próxima apertura: {mod.nextCohortDate}
                      </p>
                    </button>
                  );
                })}
              </div>

              {/* Right 7 Cols: Active Syllabus & Direct Enrollment */}
              <div className="lg:col-span-7 bg-white text-slate-900 rounded-xl p-6 md:p-8 border border-stone-200 space-y-6">
                <div className="flex flex-wrap items-baseline justify-between gap-2 pb-4 border-b border-stone-200">
                  <div className="text-xs text-stone-500">
                    <span className="font-mono-tabular font-semibold text-[var(--tenant-primary)]">
                      {selectedAcademyModule.number}
                    </span>
                    <span className="mx-1.5" aria-hidden="true">·</span>
                    <span>{selectedAcademyModule.modality}</span>
                    <span className="mx-1.5" aria-hidden="true">·</span>
                    <span className="font-mono-tabular">Inicio: {selectedAcademyModule.nextCohortDate}</span>
                  </div>
                  <span className="text-xl font-semibold text-slate-900 font-mono-tabular">
                    {formatMoney(selectedAcademyModule.priceCOP)}
                  </span>
                </div>

                <div>
                  <h3 className="text-2xl font-semibold text-slate-900 balance-text">
                    {selectedAcademyModule.title}
                  </h3>
                  <p className="text-xs text-stone-500 mt-1">
                    Dirigido a: {selectedAcademyModule.audience} · Imparte: {selectedAcademyModule.instructor}
                  </p>
                  <p className="text-sm text-slate-600 mt-3 leading-relaxed">
                    {selectedAcademyModule.summary}
                  </p>
                </div>

                <div>
                  <h4 className="text-xs font-semibold text-slate-900 tracking-wide mb-3">
                    Temario Ejecutivo del Módulo
                  </h4>
                  <ul className="space-y-2 text-xs text-slate-700">
                    {selectedAcademyModule.topics.map((topic, i) => (
                      <li key={i} className="flex items-start gap-2.5">
                        <span className="font-mono-tabular font-semibold text-[var(--tenant-primary)]">
                          0{i + 1}.
                        </span>
                        <span>{topic}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <form
                  onSubmit={handleAcademyEnroll}
                  className="pt-5 border-t border-stone-200 space-y-3"
                >
                  <p className="text-xs font-semibold text-slate-900">
                    Reservar lugar en próxima generación ({selectedAcademyModule.nextCohortDate})
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      type="text"
                      required
                      placeholder="Nombre completo del participante"
                      value={academyStudentName}
                      onChange={(e) => setAcademyStudentName(e.target.value)}
                      className="px-3.5 py-2 bg-[#F6F6F4] border border-stone-300 rounded-lg text-xs text-slate-900 focus:outline-none focus:border-[var(--tenant-primary)]"
                    />
                    <input
                      type="email"
                      required
                      placeholder="Correo electrónico para temario y acceso"
                      value={academyStudentEmail}
                      onChange={(e) => setAcademyStudentEmail(e.target.value)}
                      className="px-3.5 py-2 bg-[#F6F6F4] border border-stone-300 rounded-lg text-xs text-slate-900 focus:outline-none focus:border-[var(--tenant-primary)]"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-4">
                    <span className="text-xs text-stone-500">
                      Modalidad presencial y virtual en {countryProfile.name}.
                    </span>
                    <button
                      type="submit"
                      className="px-5 py-2.5 bg-[var(--tenant-primary)] hover:brightness-110 text-white text-xs font-medium rounded-lg transition-colors whitespace-nowrap"
                    >
                      Inscribirme al {selectedAcademyModule.number}
                    </button>
                  </div>
                  {academyNotice && (
                    <p className="text-xs font-medium text-[#14532D] pt-1">{academyNotice}</p>
                  )}
                </form>
              </div>
            </div>
          </div>
        </section>}

        {/* SECTION 5: CONTACT THE CURRENT AGENCY */}

        {(!tenantSlug || page.showContact) && <section id="contacto" className="py-20 bg-white border-t border-stone-200/90">
          <div className="max-w-[1200px] mx-auto px-6">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
              {/* Left 5 Cols: Real Zapopan Office Details */}
              <div className="lg:col-span-5 space-y-6">
                <div>
                  <p className="text-xs font-medium text-stone-500 tracking-wide mb-2">
                    Atención Patrimonial Personalizada
                  </p>
                  <h2 className="text-3xl md:text-4xl font-semibold text-slate-900 tracking-tight balance-text">
                    {tenantSlug ? (page.contactTitle || `Oficina y atención de ${publicCompanyName}`) : `Oficina y atención en ${countryProfile.name}`}
                  </h2>
                  <p className="text-sm text-slate-600 mt-3 leading-relaxed">
                    {tenantSlug ? (page.contactDescription || `Contacta directamente a ${publicCompanyName} para conocer sus horarios y servicios publicados.`) : `Contacta directamente a ${publicCompanyName} para conocer sus opciones de atención y los términos de los servicios que haya publicado.`}
                  </p>
                </div>

                <div className="space-y-4 pt-4 border-t border-stone-200 text-sm">
                  <div className="flex items-start gap-3">
                    <MapPin className="w-4 h-4 text-[var(--tenant-primary)] mt-1 shrink-0" />
                    <div>
                      <p className="font-semibold text-slate-900">Oficina y atención de {publicCompanyName}</p>
                      <p className="text-xs text-slate-600 mt-0.5">
                        {tenantSlug ? (publicCatalog.brand?.publicOfficeAddress || 'Dirección no publicada; consulta con la inmobiliaria.') : 'Datos de sede configurables por cada inmobiliaria'}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-3">
                    <Phone className="w-4 h-4 text-[var(--tenant-primary)] mt-1 shrink-0" />
                    <div>
                      <p className="font-semibold text-slate-900">Teléfono Directo y Recepción</p>
                      {publishedPhone ? <a
                        href={`tel:${publishedPhone.replace(/[^\d+]/g, '')}`}
                        className="text-xs font-mono-tabular text-[var(--tenant-primary)] hover:underline mt-0.5 inline-block"
                      >
                        {publishedPhone}
                      </a> : <p className="text-xs text-stone-600 mt-0.5">Teléfono no publicado</p>}
                    </div>
                  </div>

                  <div className="flex items-start gap-3">
                    <Mail className="w-4 h-4 text-[var(--tenant-primary)] mt-1 shrink-0" />
                    <div>
                      <p className="font-semibold text-slate-900">Correo Corporativo · {organizationBrand}</p>
                      <a
                        href={`mailto:${branding.email || (tenantSlug ? '' : 'mkt.jcinmobili@gmail.com')}`}
                        className="text-xs font-mono-tabular text-[var(--tenant-primary)] hover:underline mt-0.5 inline-block"
                      >
                        {branding.email || (tenantSlug ? 'Correo no publicado' : 'mkt.jcinmobili@gmail.com')}
                      </a>
                    </div>
                  </div>
                </div>

                {tenantSlug && branding.whatsapp && /^\+?[0-9\s()-]{7,24}$/.test(branding.whatsapp) && (
                  <a href={`https://wa.me/${branding.whatsapp.replace(/\D/g, '')}`}
                    target="_blank" rel="noopener noreferrer"
                    className="inline-flex rounded-lg border px-4 py-2 text-sm font-semibold text-[var(--tenant-primary)]">
                    WhatsApp de {publicCompanyName}
                  </a>
                )}
                                {/* Scheduled Visits Log if user booked any property tour during session */}
                {scheduledVisitsLog.length > 0 && (
                  <div className="p-4 bg-[#F6F6F4] border border-stone-200 rounded-xl space-y-2">
                    <p className="text-xs font-semibold text-slate-900">
                      Tus Citas Registradas en esta Sesión ({scheduledVisitsLog.length})
                    </p>
                    <ul className="space-y-1.5 text-xs text-slate-600">
                      {scheduledVisitsLog.map((v, i) => (
                        <li key={i} className="font-mono-tabular">
                          · {v.code}: {v.modality} ({v.date}) — {v.name}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              {/* Right 7 Cols: Validated Lead Form */}
              <div className="lg:col-span-7 bg-[#F9F9F7] border border-stone-200/90 rounded-xl p-6 md:p-8">
                {!automaticContactEnabled && (Boolean(tenantSlug) || !contactFallbackEmail) ? (
                  <div role="status" className="rounded-xl border border-amber-300 bg-amber-50 p-5 text-sm text-amber-950">
                    <h3 className="font-semibold">Contacto temporalmente no disponible</h3>
                    <p className="mt-2">
                      {tenantSlug
                        ? 'Esta inmobiliaria aún no ha aprobado su política de tratamiento de datos para recibir consultas mediante este portal.'
                        : 'INMOJCO todavía no tiene un correo comercial configurado para recibir consultas.'}
                      {' '}No solicitaremos tus datos a través de este formulario hasta que esté legalmente habilitado.
                    </p>
                    {tenantSlug ? (
                      <p className="mt-2">Puedes consultar el catálogo público y volver cuando la inmobiliaria habilite sus medios de contacto.</p>
                    ) : (
                      <div className="mt-4 flex flex-wrap items-center gap-3">
                        <p className="w-full">¿Quieres utilizar INMOJCO para tu inmobiliaria? Puedes crear tu cuenta desde aquí.</p>
                        <AuthAccessButton showIdentity={false} initialMode="SIGN_UP" />
                      </div>
                    )}
                  </div>
                ) : contactSubmitted ? (
                  <div className="py-8 text-center space-y-4">
                    <div className="w-10 h-10 rounded-full bg-[#14532D] text-white flex items-center justify-center mx-auto">
                      <Check className="w-5 h-5" />
                    </div>
                    <h3 className="text-2xl font-semibold text-slate-900">
                      {automaticContactEnabled ? 'Consulta registrada correctamente' : 'Consulta preparada — envío pendiente'}
                    </h3>
                    <p className="text-sm text-slate-600 max-w-md mx-auto leading-relaxed">
                      {automaticContactEnabled
                        ? <>Gracias, <strong>{contactName}</strong>. Tu consulta de <strong>{contactService}</strong> quedó registrada en el CRM de <strong>{publicCompanyName}</strong>. La inmobiliaria podrá responderte a los datos facilitados; todavía no se ha confirmado una cita ni un tiempo de respuesta.</>
                        : <>Gracias, <strong>{contactName}</strong>. Tu consulta está preparada, pero aún no se ha enviado. Utiliza el correo publicado para solicitar atención.</>}
                    </p>
                    {!automaticContactEnabled && contactFallbackEmail && (
                      <a
                        href={`mailto:${contactFallbackEmail}?subject=${encodeURIComponent(`Consulta web: ${contactService}`)}&body=${encodeURIComponent(`Nombre: ${contactName.trim()}\nCorreo: ${contactEmail.trim()}\nTeléfono: ${contactPhone.trim()}\nServicio: ${contactService}\nMensaje: ${contactNotes.trim()}`)}`}
                        className="inline-flex items-center justify-center px-4 py-2 bg-[var(--tenant-primary)] text-white text-xs font-medium rounded-lg"
                      >
                        Abrir mi correo para enviar la consulta
                      </a>
                    )}
                    {!automaticContactEnabled && <p className="text-xs text-slate-500">
                      El envío depende de tu aplicación de correo. Verifica el destinatario y pulsa Enviar allí.
                    </p>}
                    <button
                      type="button"
                      onClick={() => {
                        setContactSubmitted(false);
                        setContactNotes('');
                        setContactTrap('');
                      }}
                      className="px-4 py-2 bg-[var(--tenant-primary)] text-white text-xs font-medium rounded-lg"
                    >
                      Preparar otra consulta
                    </button>
                  </div>
                ) : (
                  <form onSubmit={handleContactSubmit} className="space-y-4">
                    <h3 className="text-lg font-semibold text-slate-900">
                      {tenantSlug ? `Consulta para ${publicCompanyName}` : 'Solicitar Asesoría, Administración o Avalúo Comercial'}
                    </h3>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label htmlFor="c-name" className="block text-xs font-medium text-slate-700 mb-1">
                          Nombre completo
                        </label>
                        <input
                          id="c-name"
                          type="text"
                          required
                          placeholder="Nombre y apellido"
                          value={contactName}
                          onChange={(e) => setContactName(e.target.value)}
                          className="w-full px-3.5 py-2.5 bg-white border border-stone-300 rounded-lg text-xs text-slate-900 focus:outline-none focus:border-[var(--tenant-primary)]"
                        />
                      </div>

                      <div>
                        <label htmlFor="c-phone" className="block text-xs font-medium text-slate-700 mb-1">
                          Teléfono / WhatsApp
                        </label>
                        <input
                          id="c-phone"
                          type="tel"
                          required
                          placeholder="Número con indicativo"
                          value={contactPhone}
                          onChange={(e) => setContactPhone(e.target.value)}
                          className="w-full px-3.5 py-2.5 bg-white border border-stone-300 rounded-lg text-xs text-slate-900 font-mono-tabular focus:outline-none focus:border-[var(--tenant-primary)]"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label htmlFor="c-email" className="block text-xs font-medium text-slate-700 mb-1">
                          Correo electrónico
                        </label>
                        <input
                          id="c-email"
                          type="email"
                          required
                          placeholder="nombre@empresa.com"
                          value={contactEmail}
                          onChange={(e) => setContactEmail(e.target.value)}
                          className="w-full px-3.5 py-2.5 bg-white border border-stone-300 rounded-lg text-xs text-slate-900 focus:outline-none focus:border-[var(--tenant-primary)]"
                        />
                      </div>

                      <div>
                        <label htmlFor="c-service" className="block text-xs font-medium text-slate-700 mb-1">
                          Servicio de interés
                        </label>
                        <select
                          id="c-service"
                          value={contactService}
                          onChange={(e) => setContactService(e.target.value)}
                          className="w-full px-3.5 py-2.5 bg-white border border-stone-300 rounded-lg text-xs text-slate-900 focus:outline-none focus:border-[var(--tenant-primary)]"
                        >
                          {tenantSlug ? (
                            <>
                              <option value="Consulta general">Consulta general</option>
                              {publicAgencyServices.map(service => <option key={service.title} value={service.title}>{service.title}</option>)}
                            </>
                          ) : (<>
                          <option value="Administración Integral de Propiedad">
                            Administración Integral de Propiedad
                          </option>
                          <option value="Promoción para Venta de Inmueble">
                            Promoción para Venta de Inmueble
                          </option>
                          <option value="Búsqueda de Propiedad en Compra o Renta">
                            Búsqueda de Propiedad en Compra o Renta
                          </option>
                          <option value="Diagnóstico Financiero y Patrimonial">
                            Diagnóstico Financiero y Patrimonial
                          </option>
                          <option value="Cotización de Mantenimiento, Persianas o Domótica">
                            Cotización de Mantenimiento, Persianas o Domótica
                          </option>
                          <option value="Inscripción en Academia Inmobiliaria">
                            Inscripción en Academia Inmobiliaria
                          </option></>)}
                        </select>
                      </div>
                    </div>

                    <div>
                      <label htmlFor="c-notes" className="block text-xs font-medium text-slate-700 mb-1">
                        Detalles de tu propiedad o requerimiento patrimonial
                      </label>
                      <textarea
                        id="c-notes"
                        rows={3}
                        placeholder="Indica ciudad, barrio, tipo de inmueble o dudas específicas..."
                        value={contactNotes}
                        onChange={(e) => setContactNotes(e.target.value)}
                        className="w-full px-3.5 py-2.5 bg-white border border-stone-300 rounded-lg text-xs text-slate-900 focus:outline-none focus:border-[var(--tenant-primary)]"
                      />
                    </div>

                    {/* Hidden field frustrates simple automated posting; SQL adds request throttling. */}
                    <div className="absolute -left-[10000px]" aria-hidden="true">
                      <label htmlFor="c-company-website">Deja este campo vacío</label>
                      <input id="c-company-website" type="text" tabIndex={-1} autoComplete="off"
                        value={contactTrap} onChange={(event) => setContactTrap(event.target.value)} />
                    </div>
                    {automaticContactEnabled && (
                      <label className="flex items-start gap-3 text-xs leading-relaxed text-slate-700">
                        <input type="checkbox" required checked={contactConsent}
                          onChange={(event) => setContactConsent(event.target.checked)}
                          className="mt-1 h-4 w-4 shrink-0" />
                        <span>He leído la <a href={privacyPolicyUrl || '#'} target="_blank" rel="noopener noreferrer" className="font-semibold underline">política de tratamiento de datos</a> de <strong>{publicCompanyName}</strong> y autorizo el uso de mi nombre, correo, teléfono y mensaje para responder esta consulta. La inmobiliaria es responsable de su tratamiento.</span>
                      </label>
                    )}
                    {tenantSlug && !automaticContactEnabled && (
                      <p className="text-xs text-amber-900" role="status">
                        La inmobiliaria aún no ha publicado su política de datos personales. Por ahora podrás preparar un correo y enviarlo manualmente; este formulario no guardará la consulta en el CRM.
                      </p>
                    )}
                    {contactError && (
                      <p role="alert" className="text-xs text-red-700 font-medium">{contactError}</p>
                    )}

                    <button
                      type="submit"
                      disabled={contactBusy}
                      className="w-full py-3 px-5 bg-[var(--tenant-primary)] hover:brightness-110 text-white text-xs font-medium rounded-lg transition-colors disabled:opacity-50"
                    >
                      {contactBusy ? 'Registrando consulta…' : automaticContactEnabled ? `Enviar consulta a ${publicCompanyName}` : 'Preparar correo de consulta'}
                    </button>
                  </form>
                )}
              </div>
            </div>
          </div>
        </section>}
      </main>

      {/* QUIET EDITORIAL FOOTER */}
      <footer className="bg-[#F6F6F4] border-t border-stone-200/90 py-12 text-xs text-stone-600" style={publicTheme?{backgroundColor:tenantSecondary,borderTopColor:tenantPrimary}:undefined}>
        <div className="max-w-[1200px] mx-auto px-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
          <div className="space-y-1">
            <p className="text-lg font-display font-bold text-slate-900">{tenantSlug ? publicCompanyName : softwareBrand}</p>
            <p>
              {tenantSlug ? (page.footerDescription || `Sitio público de ${publicCompanyName}`) : 'Proveedor de licencias SaaS · Información del vendedor y atención al consumidor'}
            </p>
            {showPlatformInformation && <div className="mt-4 border-t border-stone-200 pt-3">
              <p className="font-semibold">Sistema Inmobiliario JCO · Proveedor de licencias SaaS</p>
              <SoftwareSellerIdentity />
              <a href="/acceso" className="mt-2 inline-block font-semibold underline underline-offset-4">Contratar software · acceso comercial independiente</a>
            </div>}
          </div>

          <div className="max-w-3xl text-xs leading-relaxed text-slate-500">
            {tenantSlug
              ? `Las publicaciones, servicios y datos comerciales son responsabilidad de ${publicCompanyName}. Las condiciones se confirman directamente con la inmobiliaria.`
              : 'INMOJCO provee tecnología de gestión. La operación inmobiliaria y los servicios profesionales son responsabilidad de cada inmobiliaria usuaria, no del proveedor tecnológico.'}
          </div>

          <div className="flex flex-wrap items-center gap-6">
            {(!tenantSlug || page.showCatalog) && <a href="#catalogo" className="hover:text-slate-900">
              Catálogo
            </a>}
            {(!tenantSlug || page.showServices) && <a href="#servicios" className="hover:text-slate-900">
              Servicios
            </a>}
            {(!tenantSlug || page.showCalculator) && <a href="#calculadora" className="hover:text-slate-900">
              Simulador
            </a>}
            {(!tenantSlug || page.showContact) && <a href="#contacto" className="hover:text-slate-900">
              Contacto
            </a>}
            {showPlatformInformation && <a href="#inmobilearning" className="hover:text-slate-900">
              Academia Inmobiliaria
            </a>}
            <a href="https://www.sic.gov.co/" target="_blank" rel="noopener noreferrer"
              aria-label="Superintendencia de Industria y Comercio - derechos del consumidor"
              className="underline underline-offset-2 hover:text-slate-900">
              Derechos del consumidor · SIC
            </a>
            <span>© {new Date().getFullYear()} {tenantSlug ? publicCompanyName : softwareBrand}.</span>
          </div>
        </div>
      </footer>

      {/* SAVED PORTFOLIO SLIDE-OVER DRAWER */}
      {isPortfolioDrawerOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label="Portafolio de propiedades guardadas"
        >
          <div className="bg-white w-full max-w-md h-full shadow-2xl border-l border-stone-200 flex flex-col justify-between p-6 overflow-y-auto">
            <div className="space-y-6">
              <div className="flex items-center justify-between pb-4 border-b border-stone-200">
                <div>
                  <h2 className="text-lg font-semibold text-slate-900">
                    Portafolio Guardado ({savedProperties.length})
                  </h2>
                  <p className="text-xs text-stone-500">
                    Propiedades seleccionadas para análisis o recorrido
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsPortfolioDrawerOpen(false)}
                  className="p-2 text-slate-500 hover:text-slate-900 rounded-lg"
                  aria-label="Cerrar portafolio"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {savedProperties.length === 0 ? (
                <p className="text-xs text-stone-500 py-8 text-center">
                  No tienes propiedades guardadas en tu portafolio. Haz clic en el icono de marcador en cualquier ficha del catálogo.
                </p>
              ) : (
                <div className="space-y-4">
                  {savedProperties.map((sp) => (
                    <div
                      key={sp.id}
                      className="p-4 border border-stone-200 rounded-lg bg-[#F9F9F7] space-y-2"
                    >
                      <div className="flex items-center justify-between text-xs text-stone-500">
                        <span className="font-mono-tabular font-semibold text-[var(--tenant-primary)]">
                          {sp.code} · {sp.neighborhood}
                        </span>
                        <button
                          type="button"
                          onClick={() => toggleSaveProperty(sp.id)}
                          className="text-stone-400 hover:text-red-700"
                        >
                          Quitar
                        </button>
                      </div>
                      <p className="text-sm font-semibold text-slate-900">{sp.title}</p>
                      <p className="text-sm font-mono-tabular font-semibold text-slate-800">
                        {sp.operation === 'Renta'
                          ? `${formatMoney(sp.monthlyRentEstimationCOP)} / mes`
                          : formatMoney(sp.priceCOP)}
                      </p>
                      <div className="pt-2 flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setIsPortfolioDrawerOpen(false);
                            setSelectedProperty(sp);
                          }}
                          className="w-full py-1.5 px-3 bg-[var(--tenant-primary)] text-white text-xs font-medium rounded"
                        >
                          Abrir Expediente y Agendar
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="pt-4 border-t border-stone-200">
              <button
                type="button"
                onClick={() => {
                  setIsPortfolioDrawerOpen(false);
                  const codes = savedProperties.map((s) => `${s.code} (${s.neighborhood})`).join(', ');
                  handleRequestDiagnosticFromSimulator(
                    `Solicitud de dossier comparativo y recorridos para portafolio guardado: ${codes || 'Consulta general'}.`
                  );
                }}
                className="w-full py-2.5 px-4 bg-[var(--tenant-primary)] text-white text-xs font-medium rounded-lg"
              >
                Solicitar Recorrido de mi Portafolio
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PROPERTY DETAIL MODAL */}
      <PropertyDetailModal
        branding={branding}
        property={selectedProperty}
        onClose={() => setSelectedProperty(null)}
        isSaved={selectedProperty ? savedPropertyIds.includes(selectedProperty.id) : false}
        onToggleSave={toggleSaveProperty}
        onScheduleVisit={(prop, visitData) => {
          setScheduledVisitsLog((prev) => [
            ...prev,
            {
              code: prop.code,
              title: prop.title,
              name: visitData.name,
              date: visitData.date,
              modality: visitData.modality
            }
          ]);
        }}
      />

      {/* CONSIGNAR / SUBMIT NEW PROPERTY MODAL */}
      <SubmitPropertyModal
        key={tenantSlug || 'platform'}
        publicSiteSlug={tenantSlug}
        branding={branding}
        isOpen={isSubmitModalOpen}
        onClose={() => setIsSubmitModalOpen(false)}
      />
    </div>
  );
}

export { App };
