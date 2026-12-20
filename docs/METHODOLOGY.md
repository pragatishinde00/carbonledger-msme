# Methodology

All numbers come from pure JavaScript functions in `js/core/` (no DOM, no storage, no AI). Each is unit-tested.

## Scope formulas
- **Scope 1** = fuel quantity (base unit L / SCM / kg) × fuel factor. Units are normalised (kL→L, tonne→kg).
- **Scope 2** = **active kWh** × grid factor (location-based). **kVAh is never used.** If a bill has only kVAh it is flagged and excluded; if the power factor is printed, kWh = kVAh × PF is allowed and marked *derived* (data quality "estimated", ×0.6 weight).
- **Scope 3 (Category 1, purchased goods)** = quantity(kg) × material factor (activity-based, preferred) else taxable value (₹) × spend factor.
- Bill periods are pro-rated across months by days; only the part inside the chosen Indian FY (Apr–Mar) counts. Missing months are flagged, never filled. Zero/negative values and bad dates are flagged, not summed.
- **Intensity**: tCO₂e per ₹1 lakh revenue; kgCO₂e per unit of output.
- **Data-quality score** = (measured×1 + estimated×0.6 + spend-based×0.3) ÷ total emissions × 100.

## Emission factors (`js/data/emission_factors.json`, version 2026.1)
| Factor | Value | Source |
|---|---|---|
| Grid (India) | 0.675 kgCO₂e/kWh | CEA CO₂ Baseline Database v22.0, FY2025-26 weighted average (1189.04 Mt ÷ 1761.28 BU) |
| Diesel | 2.68 kgCO₂e/L | IPCC 2006 Vol.2 Ch.2 |
| Petrol | 2.31 /L | IPCC 2006 |
| LPG | 2.98 /kg | IPCC 2006 |
| PNG | 1.93 /SCM | IPCC 2006 with assumed NCV |
| Coal | 1.85 /kg | IPCC 2006 sub-bituminous, assumed NCV |
| Furnace oil | 2.97 /L | IPCC 2006 |
| Materials (steel 2.1, aluminium 9.2, copper 3.8, plastics 3.1, paper 1.1, chemicals 1.8, cement 0.93, glass 1.4, rubber 2.8, textiles 8.0 kg/kg) | approximate | UK DESNZ / ICE-style published values |
| Spend factors (₹) | 0.002–0.006 kg/₹ | **Illustrative** only |

**Differences from the blueprint / items verified**
- Grid **0.675 kgCO₂/kWh** matches the blueprint and published summaries of **CEA CO₂ Baseline Database v22.0** (Aug 2026, FY 2025–26 all-India weighted average including renewables). Earlier versions: **v21.0** (FY 2024–25) = `0.710 kgCO₂/kWh`, **v20.0** (FY 2023–24) = `0.727 kgCO₂/kWh`. We could not open the raw CEA workbook directly in this environment, so please confirm against the official CEA spreadsheet before formal filings.
- Diesel **2.68 kgCO₂e/L** matches the blueprint and IPCC 2006 Vol.2 Ch.2 (74,100 kg CO₂/TJ, ~36 MJ/L → ~2.67–2.68 kg CO₂/L). Note: UK DESNZ/DEFRA 2024–2025 forecourt diesel (`~2.51–2.52 kgCO₂e/L`) assumes a 7% biodiesel blend, which is not used here.
- Other fuels: Petrol ~2.27–2.31 kg/L (IPCC 2006 69,300 kg/TJ), LPG ~2.98–3.00 kg/kg (63,100 kg/TJ), Furnace oil ~2.97–3.02 kg/L (77,400 kg/TJ), PNG ~1.93–2.0 kg/SCM (56,100 kg/TJ, NCV-dependent), Coal ~1.85 kg/kg (Indian sub-bituminous NCV-dependent; bituminous is higher ~2.48–2.60 kg/kg).
- Material and spend factors are approximate/illustrative (UK DESNZ / ICE / US EPA USEEIO-style ranges). Replace them with supplier-specific or verified lifecycle tables before external audits.
- Each report stores the factor version it used; admins add new versions (never edits old ones).

## Savings engine (`upgrades.js`, `finance.js`, `detectors.js`)
- APFC size: kVAR = kW × (tan φ₁ − tan φ₂), target PF 0.99. PF-penalty detector uses bills with PF < 0.95.
- Solar size = 80 % of annual kWh ÷ state yield; saving = generated kWh × average tariff (own capex) or × (tariff − PPA rate) for RESCO.
- Efficiency upgrades: applicable share × saving % of remaining kWh; capex per applicable kW. Upgrades are applied in a fixed order on the **remaining** kWh, so combined savings never exceed physical use (no double counting); solar is sized on what remains; solar and RESCO are mutually exclusive.
- NPV (discount rate, tariff escalation, solar degradation/opex), IRR (bisection), simple payback, MAC = (capex − PV(savings)) ÷ PV(tCO₂e).
- All assumptions are in `js/data/assumptions.json` with a source note and are editable in Company Settings. They are **screening estimates, not quotes**.

## Green-Loan Readiness Score (0–100)
30 data completeness + 20 months of history (12 = full) + 20 verified-document share + 15 projected savings (relative to 25 % of electricity cost) + 15 payback quality (24 months = full, 84 = zero). Indicative self-assessment, not a credit rating.

## Limitations
- Parsing is regex-based and OCR is imperfect: every value is reviewed by a human before saving.
- Only Scope 3 Category 1 is covered. Location-based Scope 2 only.
- Benchmarks are illustrative until real peer data is contributed.
- Passports are self-declared; not government certification or third-party verification.
- PDFs use built-in fonts, so they are in English with "Rs." (Hindi/Marathi apply to the app UI).

## Updating factors
Admin Panel → Emission factors → *Add new version* (copies the current set, changes grid value and citation). Make it default; old reports keep their version.
