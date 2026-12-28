// Whose pages may be shown as a picture without asking anybody. What US federal employees
// write as part of their job has no copyright in the US (17 U.S.C. 105), so those pages are
// on by default. News, company, state and foreign pages belong to someone, so they are shown
// as a short quote with the name, unless the owner adds the site in the settings.
// A seal may stay in view on a page, but never as if the agency backs the video.
const FEDERAL = {
  'ftc.gov': 'Federal Trade Commission', 'fbi.gov': 'FBI', 'ic3.gov': 'FBI Internet Crime Complaint Center', 'justice.gov': 'US Department of Justice', 'cisa.gov': 'CISA', 'nist.gov': 'NIST', 'nsa.gov': 'NSA', 'secretservice.gov': 'US Secret Service', 'dhs.gov': 'Department of Homeland Security', 'dea.gov': 'DEA', 'ice.gov': 'ICE', 'cbp.gov': 'US Customs and Border Protection', 'fema.gov': 'FEMA', 'ready.gov': 'Ready.gov', 'usmarshals.gov': 'US Marshals Service', 'atf.gov': 'ATF', 'ojp.gov': 'Office of Justice Programs', 'uspis.gov': 'US Postal Inspection Service', 'identitytheft.gov': 'IdentityTheft.gov', 'onguardonline.gov': 'OnGuardOnline',
  'sec.gov': 'SEC', 'investor.gov': 'SEC, Investor.gov', 'cftc.gov': 'CFTC', 'treasury.gov': 'US Treasury', 'irs.gov': 'IRS', 'fincen.gov': 'FinCEN', 'occ.gov': 'Office of the Comptroller of the Currency', 'occ.treas.gov': 'Office of the Comptroller of the Currency', 'fdic.gov': 'FDIC', 'ncua.gov': 'NCUA', 'consumerfinance.gov': 'Consumer Financial Protection Bureau', 'cfpb.gov': 'Consumer Financial Protection Bureau', 'treasurydirect.gov': 'TreasuryDirect', 'fiscaldata.treasury.gov': 'US Treasury Fiscal Data', 'usmint.gov': 'US Mint', 'ffiec.gov': 'FFIEC', 'federalreserve.gov': 'Federal Reserve Board', 'bea.gov': 'Bureau of Economic Analysis', 'bls.gov': 'Bureau of Labor Statistics', 'census.gov': 'US Census Bureau', 'sba.gov': 'Small Business Administration', 'uspto.gov': 'US Patent and Trademark Office', 'copyright.gov': 'US Copyright Office', 'commerce.gov': 'Department of Commerce', 'ntia.gov': 'NTIA',
  'congress.gov': 'Congress.gov', 'govinfo.gov': 'GovInfo', 'federalregister.gov': 'Federal Register', 'regulations.gov': 'Regulations.gov', 'ecfr.gov': 'eCFR', 'house.gov': 'US House', 'senate.gov': 'US Senate', 'gao.gov': 'Government Accountability Office', 'cbo.gov': 'Congressional Budget Office', 'whitehouse.gov': 'The White House', 'supremecourt.gov': 'US Supreme Court', 'uscourts.gov': 'US Courts', 'usa.gov': 'USA.gov',
  'fcc.gov': 'FCC', 'fda.gov': 'FDA', 'cdc.gov': 'CDC', 'nih.gov': 'NIH', 'hhs.gov': 'Department of Health and Human Services', 'cms.gov': 'CMS', 'medicare.gov': 'Medicare', 'ssa.gov': 'Social Security Administration', 'va.gov': 'Veterans Affairs', 'dol.gov': 'Department of Labor', 'osha.gov': 'OSHA', 'ed.gov': 'Department of Education', 'studentaid.gov': 'Federal Student Aid', 'state.gov': 'US State Department', 'defense.gov': 'US Department of Defense', 'war.gov': 'US Department of War', 'dot.gov': 'Department of Transportation', 'nhtsa.gov': 'NHTSA', 'faa.gov': 'FAA', 'fmcsa.dot.gov': 'FMCSA', 'epa.gov': 'EPA', 'cpsc.gov': 'Consumer Product Safety Commission', 'energy.gov': 'Department of Energy', 'eia.gov': 'Energy Information Administration', 'nasa.gov': 'NASA', 'noaa.gov': 'NOAA', 'weather.gov': 'National Weather Service', 'usgs.gov': 'USGS', 'nsf.gov': 'National Science Foundation', 'usda.gov': 'USDA', 'quantum.gov': 'National Quantum Initiative', 'nps.gov': 'National Park Service',
};

const hostOf = (url) => new URL(url).hostname.toLowerCase().replace(/^www\./, '').replace(/\.$/, '');
const under = (host, site) => host === site || host.endsWith(`.${site}`);
export function agencyOf(url) { const host = hostOf(url); const site = Object.keys(FEDERAL).filter((s) => under(host, s)).sort((a, b) => b.length - a.length)[0]; return site ? FEDERAL[site] : host.endsWith('.mil') ? host : null; }
export const siteName = (url) => agencyOf(url) ?? hostOf(url);
export { hostOf };

// "official" (the default), "off", or the sites the owner added.
export function mayShow(url, { pagePictures = 'official', pageSites = [] } = {}) {
  if (pagePictures === 'off') return { ok: false, why: 'page pictures are turned off in the settings' };
  let host; try { host = hostOf(url); } catch { return { ok: false, why: 'its address can\'t be read' }; }
  if (agencyOf(url) || pageSites.some((s) => /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(s) && under(host, s.toLowerCase().replace(/^www\./, '')))) return { ok: true };
  return { ok: false, why: `${host} isn't a US federal site, so its page belongs to someone. A short quote is shown` };
}
