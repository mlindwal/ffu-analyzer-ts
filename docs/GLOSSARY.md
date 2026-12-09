# Glossary: FFU and Swedish construction procurement

A working vocabulary for reading a Swedish tender package (_förfrågningsunderlag_, FFU) and for
reasoning about what the analyzer should answer. Terms are Swedish first, then English, then what
they mean in practice. Where it helps, entries point at the sample package in `data/ffu/`
(the Ekalund industrial area, a civil works project: roads, water and sewer, lighting).

Conventions used below:

- **B** = _beställare_ (the client), **E** = _entreprenör_ (the contractor). The AF documents use these
  abbreviations throughout, so the glossary does too.
- `AFC.47` style codes are AMA AF headings (see [The AMA code system](#the-ama-code-system)).
- "AB 04 x:y" means chapter x, section (§) y of AB 04.

## Contents

1. [The big picture](#the-big-picture)
2. [This package at a glance](#this-package-at-a-glance)
3. [Parties and roles](#parties-and-roles)
4. [Public procurement (LOU)](#public-procurement-lou)
5. [The FFU and its documents](#the-ffu-and-its-documents)
6. [Standard contracts and reference works](#standard-contracts-and-reference-works)
7. [The AMA code system](#the-ama-code-system)
8. [Contract forms](#contract-forms)
9. [Money](#money)
10. [Time](#time)
11. [Inspection, defects and handover](#inspection-defects-and-handover)
12. [Work environment and site rules](#work-environment-and-site-rules)
13. [Permits and environment](#permits-and-environment)
14. [Civil works vocabulary (mark, VA, el)](#civil-works-vocabulary-mark-va-el)
15. [Abbreviation index](#abbreviation-index)
16. [How these terms map to the codebase](#how-these-terms-map-to-the-codebase)

---

## The big picture

A public construction project in Sweden typically moves through these stages:

```
 Projektering ─► Upphandling ─────────────────────────► Kontrakt ─► Utförande ─► Besiktning ─► Garantitid
 (design)        (procurement)                          (contract)  (execution)  (inspection)   (warranty)
                   │
                   ├─ Annonsering        tender is published (here: in Tendsign)
                   ├─ FFU                the tender package: what to build, on what terms
                   ├─ Anbudstid          bidding period: questions, answers, KFU/Ändrings-PM
                   ├─ Anbud              bids are submitted
                   ├─ Prövning           bidders qualified, bids evaluated
                   ├─ Tilldelningsbeslut award decision
                   └─ Avtalsspärr        standstill period before the contract can be signed
```

The FFU answers four questions for a bidder, and most questions people ask the analyzer fall into one:

| Question                        | Where the answer usually lives                                  |
| ------------------------------- | --------------------------------------------------------------- |
| What must I build?              | Mängdförteckning / mängdbeskrivning, ritningar, beskrivningar   |
| On what commercial/legal terms? | AF (administrative rules), AB 04 and its amendments             |
| How is my bid judged?           | AF section AFB (procurement rules), anbudsformulär              |
| What site conditions apply?     | PM Geoteknik, MUR, permits, arbetsmiljöplan, the AFC.1 headings |

## This package at a glance

Short facts from the sample package's AF (`09.1 AF Ekalunds Industriområde.pdf`), useful as
anchors for the terms below:

| Aspect                      | Value in this package                                            | AF heading |
| --------------------------- | ---------------------------------------------------------------- | ---------- |
| Procurement procedure       | Öppet förfarande under LOU                                       | AFB.1      |
| Award criterion             | Price only (lowest bid sum among qualified bidders)              | AFB.63     |
| Upphandlingsform            | Generalentreprenad                                               | AFA.3      |
| Entreprenadform             | Utförandeentreprenad under AB 04                                 | AFA.4      |
| Ersättningsform             | Mängdkontrakt (unit prices × measured quantities), indexreglerad | AFA.5      |
| Reference works             | AMA AF 21, AMA Anläggning 23, MER Anläggning 23, MER El 22       | AFA.7      |
| Bidding platform            | Tendsign                                                         | AFB.31     |
| Standstill period           | 10 days                                                          | AFB.64     |
| Change memos during bidding | `KFU 1 Ändrings PM`, `KFU 2 Ändrings PM`                         | AFB.33     |

## Parties and roles

- **Byggherre** (_developer / owner_): the party who has a project built for itself and carries the
  legal responsibilities of the owner (e.g. under the Work Environment Act). Often the same as the
  beställare; the AF lists both under AFA.11 and AFA.12.
- **Beställare, B** (_client, employer_): the contracting party who orders the works.
- **Upphandlande myndighet** (_contracting authority_): a public body (municipality, region, state
  agency, publicly owned company) that must follow LOU when buying.
- **Entreprenör, E** (_contractor_): the party that carries out the works.
- **Anbudsgivare / anbudslämnare** (_bidder, tenderer_): a company that submits a bid.
- **Leverantör** (_supplier_): the LOU term for any company offering goods, services or works.
- **Generalentreprenör** (_main contractor_): a contractor that holds the single contract with B and
  coordinates subcontractors. See [Generalentreprenad](#contract-forms).
- **Underentreprenör, UE** (_subcontractor_): a contractor hired by E, not by B. AFC.35 sets the rules.
- **Sidoentreprenör** (_side contractor_): another contractor hired directly by B working on or near the
  same site. AFC.131 tells E who they are and what coordination is expected.
- **Projektör** (_designer, design consultant_): engineers/architects who produced the drawings and
  descriptions (AFA.13).
- **Nätägare** (_network owner_): owner of utility networks (power, water, telecom) affected by the
  works (AFA.15).
- **Ombud** (_authorised representative_): the person who can bind a party in contract matters. Both
  sides name one (AFC.311, AFC.321).
- **Projektledare** (_project manager_), **byggledare** (_site supervisor for B_),
  **kontrollant** (_B's inspector_, AFC.313).
- **Platschef / arbetschef** (_site manager / construction manager on E's side_, AFC.323).
- **Besiktningsman / besiktningsförrättare** (_inspector_): an independent person appointed by B who
  carries out the formal inspections under AB 04 chapter 7 (AFC.718).
- **BAS-P / BAS-U** (_work environment coordinator for design / for execution_): see
  [Work environment](#work-environment-and-site-rules).
- **Länsstyrelsen** (_County Administrative Board_): the regional state authority that issues many
  environmental permits and exemptions (e.g. document 13.16 and the dispensations).
- **Väghållare** (_road authority_): whoever operates the road (municipality or Trafikverket); must be
  notified of works affecting traffic (AFC.173).

## Public procurement (LOU)

- **LOU, Lagen om offentlig upphandling** (2016:1145) (_Public Procurement Act_): governs how public
  bodies buy. Sibling laws: **LUF** (utilities: water, energy, transport) and **LUK** (concessions).
- **Upphandling** (_procurement_): the whole process of buying under LOU.
- **Upphandlingsdokument** (_procurement documents_): the LOU term (1 kap. 23 §). In construction it is
  still called the **förfrågningsunderlag (FFU)**; the AF says the two mean the same (AFA.7).
- **Upphandlingsförfarande** (_procedure_):
  - **Öppet förfarande** (_open procedure_): anyone may bid; no prequalification round. Used here.
  - **Selektivt förfarande** (_restricted_): companies first apply, then only invited ones bid.
  - **Förhandlat förfarande** (_negotiated_): B may negotiate with bidders.
  - **Förenklat förfarande** (_simplified_): for values below the EU thresholds.
  - **Direktupphandling** (_direct award_): very small purchases without a formal tender.
- **Tröskelvärde** (_threshold value_): EU value limit above which the full EU procedures apply.
- **Annonsering** (_publication_): the notice that starts the procurement.
- **Upphandlingssystem** (_e-tendering platform_): here **Tendsign**. Documents, questions, answers and
  bids all go through it.
- **Anbudstid** (_bidding period_): from publication until **anbudstidens utgång** (_bid deadline_, AFB.42).
- **Frågor under anbudstiden** (_clarification questions_): bidders' questions; answers are shared with
  all bidders and become part of the FFU (AFB.35).
- **Kompletterande förfrågningsunderlag, KFU** (_tender addendum_): changes/additions issued during the
  bidding period (AFB.33). See [Ändrings-PM](#the-ffu-and-its-documents).
- **Projektgenomgång / visning** (_site visit, project walkthrough_, AFB.34).
- **Anbud** (_bid, tender_): the bidder's offer. **Huvudanbud** (_main bid_, AFB.411),
  **alternativt utförande** (_alternative solution_, AFB.413), **komplettering till anbud**
  (_bid supplement_, AFB.414).
- **Anbudsformulär** (_bid form_): the form the bid is submitted on; here an Excel workbook
  (`13.1 Anbudsformulär …xlsx`) whose tabs include the quantity lists and an hourly-rate sheet
  (**prisbilaga**). The **anbudssumma** (_bid sum_) is computed from it.
- **Anbudets giltighetstid** (_bid validity period_): how long a bid stays binding (AFB.43).
- **Anbudsöppning** (_bid opening_, AFB.5).
- **Prövning** (_assessment_), three steps (AFB.6):
  1. **Uteslutning** (_exclusion_, AFB.61): mandatory and optional grounds for excluding a bidder
     (crimes, unpaid taxes, bankruptcy …).
  2. **Kvalificering / lämplighet** (_qualification, suitability_, AFB.62): **behörighet** (registration),
     **ekonomisk och finansiell ställning** (financial standing, e.g. credit rating),
     **teknisk och yrkesmässig kapacitet** (references, staff, systems). A bidder may rely on another
     company's capacity (**åberopande av annans kapacitet**, AFB.624).
  3. **Utvärdering / prövning av anbud** (_evaluation_, AFB.63) on the **tilldelningsgrund**
     (_award basis_): **pris** (price only), **kostnad** (life-cycle cost) or **bästa förhållandet mellan
     pris och kvalitet** (best price-quality ratio, often with deductions/additions per quality criterion).
     The economically most advantageous bid is called **det ekonomiskt mest fördelaktiga anbudet**.
- **ESPD** (_European Single Procurement Document_): a standard self-declaration form for exclusion and
  qualification.
- **Skall-krav / ska-krav** (_mandatory requirement_): failing one rejects the bid.
  **Bör-krav** (_desirable requirement_): may score but is not mandatory.
- **Särskilda kontraktsvillkor** (_special contract conditions_), e.g. **sysselsättningskrav**
  (_employment requirement_: E must offer jobs/internships to unemployed people, document 13.7).
- **Tilldelningsbeslut** (_award decision_): B's decision who wins; not yet a binding contract (AFB.64).
- **Avtalsspärr** (_standstill period_): a waiting period (10 days here) after the award during which no
  contract may be signed, so losing bidders can challenge.
- **Överprövning** (_review proceedings_): a losing bidder's challenge in the administrative court.
- **Avbrytande** (_cancellation_): B may cancel the procurement on objective grounds (AFB.2).
- **Sekretess** (_confidentiality_): bids become public documents after award, subject to
  confidentiality rules under OSL (AFB.65).
- **Kontraktstecknande** (_contract signing_, AFB.67); here the **uppdragsbeställning** (_order
  document_) acts as the contract (AFC.11).
- **Ramavtal** (_framework agreement_): an agreement with fixed terms from which individual orders are
  called off.

## The FFU and its documents

- **Förfrågningsunderlag, FFU** (_tender documents, invitation to tender_): everything B gives bidders
  to price the job. After signing, the same documents (plus the bid and contract) become the
  **kontraktshandlingar** (_contract documents_).
- **Förteckning över förfrågningsunderlag** (_list of tender documents_, AFB.32): the authoritative index.
  Its numbering is what the filenames carry (`09.1`, `10.1`, `13.22` …).
- **Handlingarnas inbördes ordning** (_order of precedence_): when contract documents contradict each
  other, AB 04 1:3 decides which prevails. The document numbers in the FFU list follow that priority:
  **a lower number wins** over a higher one (AF over quantities over drawings over other documents),
  and a later supplement prevails over what it amends. Numbers missing from a package (e.g. 4, 5, 7, 8,
  11 here) are positions for document types this package doesn't contain.
- **Revidering, rev.** (_revision_): a reissued document, identified by a revision date
  (`… rev. 2025-05-13.pdf`). The newest revision supersedes older ones; old revisions often remain in
  the package for traceability.
- **BET.** (_beteckning, revision letter_): the letter of a revision in a document's header (`A` for the first
  revision). Changed lines carry the same letter in the margin, and changed figures are often highlighted;
  removed text is struck through.
- **Ändrings-PM** (_change memo_): a memo listing what changed in a KFU round, usually pointing at the
  revised documents (`KFU 1 Ändrings PM 2025-05-13.pdf`). "KFU 1", "KFU 2" are numbered rounds.
- **PM** (_promemoria, memo_): a short technical report, e.g. **PM Geoteknik**.
- **Kompletteringar, förtydliganden** (_supplements, clarifications_): see document 13.9.

The document types, in the order the FFU list uses for this package:

| No. | Swedish                                            | English / what it is                                                               |
| --- | -------------------------------------------------- | ---------------------------------------------------------------------------------- |
| 2   | Ändringar i AB 04 (sammanställning i AF, AFC.111)  | Project-specific changes to the standard contract terms                            |
| 3   | AB 04                                              | The standard general conditions (not attached; bidders are expected to own it)     |
| 6   | Särskilda mät- och ersättningsregler (MER, avsteg) | Measurement/payment rules for quantities, and deviations from them (`6.3 Avsteg…`) |
| 9   | Administrativa föreskrifter, AF                    | Administrative regulations: procurement rules and contract terms for this project  |
| 10  | Mängdförteckning / mängdbeskrivning                | Bill of quantities with descriptive text (see below)                               |
| 12  | Ritningsförteckning + ritningar                    | Drawing list and drawings                                                          |
| 13  | Övriga handlingar                                  | Other documents: bid form, reports, permits, plans, lists                          |

Other document types you will meet in other packages:

- **Teknisk beskrivning, TB** (_technical specification_): describes materials and workmanship, organised
  by AMA codes. Here that role is filled by the descriptive text in the mängdbeskrivning.
- **Rambeskrivning / funktionsbeskrivning** (_outline / performance specification_): used in design-build
  contracts where E designs.
- **Mängdförteckning, MF** (_bill of quantities_): items with a code, a description, a unit and a
  quantity; the bidder fills in a unit price.
- **Mängdbeskrivning** (_bill of quantities with descriptions_): a combined BoQ and specification, the
  usual civil works format.
- **Ej prissatt / prissatt** (_unpriced / priced_): the FFU contains the **ej prissatt** version; the bidder
  returns it priced.
- **Ritning** (_drawing_) and **ritningsförteckning** (_drawing register_). Drawing numbers encode the
  discipline, e.g. **M** = mark (civil/landscape) and **E** = el (electrical): `M-01.1-0000`.
- **Kodlista** (_code list_): e.g. `13.11 Kodlista Rithandboken` lists the codes used for objects in the
  CAD drawings and deliveries.
- **Markteknisk undersökningsrapport, MUR** (_ground investigation report, factual_): measured soil and
  groundwater data. **PM Geoteknik** is the interpretation and design advice built on it.
- **Bilaga** (_appendix, attachment_).
- **Förteckning** (_list, schedule_): e.g. **växtförteckning** (plant schedule),
  **vägmärkesförteckning** (road sign schedule), **stolp- och armaturförteckning** (lighting pole and
  luminaire schedule).
- **Skötselplan** (_maintenance/care plan_, for planting and green areas).
- **Relationshandlingar** (_as-built documents_): drawings and data updated to show what was actually
  built, delivered by E at the end (AFC.242).

## Standard contracts and reference works

Swedish construction runs on agreed standard documents rather than bespoke contracts. An FFU refers
to them and only lists deviations.

- **AB 04** (_Allmänna bestämmelser för byggnads-, anläggnings- och installationsentreprenader_):
  general conditions for **utförandeentreprenad** (B designs, E builds). Chapters:
  1 Kontraktshandlingar, 2 Utförande, 3 Organisation, 4 Tider, 5 Ansvar och avhjälpande, 6 Ekonomi,
  7 Besiktning, 8 Hävning, 9 Tvistelösning. The AF's AFC.1 to AFC.9 mirror them.
- **ABT 06**: the counterpart for **totalentreprenad** (design-build).
- **ABK 09**: general conditions for consultants (designers).
- **ABFF 04**: conditions for property maintenance contracts.
- **AB 25 / ABT 25**: the successors to AB 04/ABT 06, published by BKK in 2025. Packages written before
  the switch, like this one, still reference AB 04.
- **BKK, Byggandets Kontraktskommitté**: the body that publishes AB/ABT/ABK.
- **Fast bestämmelse** (_fixed provision_): a clause in AB 04 that can only be changed if the change is
  listed in the AF's **sammanställning över ändringar i AB 04** (AFC.111). If an AF heading changes
  AB 04 and is not on that list, the change may not apply.
- **AMA** (_Allmän material- och arbetsbeskrivning_): reference books of standard requirements on
  materials and workmanship, published by Svensk Byggtjänst. A description only needs to cite a code
  and add project specifics. Editions carry a year:
  - **AMA AF** (here **AMA AF 21**): standard administrative provisions, the template for every AF.
  - **AMA Anläggning** (here **AMA Anläggning 23**): civil works (earthworks, roads, pipes).
  - **AMA Hus** (buildings), **AMA EL** (electrical), **AMA VVS & Kyl** (HVAC/plumbing).
- **RA** (_Råd och anvisningar_): companion guidance to each AMA book, aimed at the writer of the
  description (e.g. RA Anläggning). Not binding on its own.
- **MER** (_Mät- och ersättningsregler_): how quantities in a mängdbeskrivning are measured and paid,
  e.g. **MER Anläggning 23**, **MER El 22**. **Avsteg** (_deviation_) documents (here `6.3 Avsteg MER
  Anläggning 23`) list project-specific changes to those rules.
- **BSAB / CoClass**: Swedish classification systems for building elements and works; AMA codes are
  built on BSAB.
- **Handbok Arbete på väg** (_road works handbook_): rules for traffic management at road works
  (document 13.4).

## The AMA code system

AMA codes are hierarchical, so the code tells you the topic before you read the text. Every AF uses
the same headings, which makes them easy to compare across tenders: the same question
("what is the warranty period?") always lands under the same code (AFC.47).

| Prefix | Covers                                     | Examples                                                                |
| ------ | ------------------------------------------ | ----------------------------------------------------------------------- |
| AFA    | General information about the project      | AFA.11 Byggherre, AFA.3 Upphandlingsform, AFA.5 Ersättningsform         |
| AFB    | Procurement rules (applies until award)    | AFB.35 Frågor, AFB.43 Anbudets giltighetstid, AFB.63 Prövning av anbud  |
| AFC    | Contract terms for an utförandeentreprenad | AFC.23 ÄTA, AFC.47 Garantitid, AFC.51 Vite, AFC.7 Besiktning            |
| AFD    | Contract terms for a totalentreprenad      | (same structure as AFC, follows ABT 06)                                 |
| AFG    | Site facilities and temporary works        | Etableringar, bodar, tillfälliga vägar (often a separate section or MF) |

Technical codes in AMA Anläggning follow the same idea: letters for the main group (e.g. **C**
earthworks, **D** pavements, **P** pipes), then digits narrowing the scope. A mängdbeskrivning item
coded under `CB…` (excavation) inherits all the AMA requirements of that code. If a code is missing a heading
number, it means "same as AMA, nothing project-specific".

## Contract forms

Three independent choices describe a contract. The AF states each under AFA.3–AFA.5.

**Upphandlingsform** (_how the work is split among contractors_):

- **Generalentreprenad** (_general contract_): one main contractor holds the contract and engages its
  own subcontractors. Used here.
- **Delad entreprenad** (_split/separate contracts_): B signs several contracts directly and coordinates
  them; one may be appointed **samordnare** (_coordinator_).
- **Samordnad generalentreprenad**: B's side contractors are handed over to the main contractor to
  coordinate.

**Entreprenadform** (_who designs_):

- **Utförandeentreprenad** (_build-only, design-bid-build_): B provides the design; E builds it and is
  responsible for workmanship, not for the design. AB 04 applies. Used here.
- **Totalentreprenad** (_design-build_): E designs and builds against B's functional requirements.
  ABT 06 applies.

**Ersättningsform** (_how E is paid_):

- **Fast pris** (_fixed price, lump sum_): one sum for the whole contract.
- **Mängdkontrakt / à-prisentreprenad** (_measured contract, unit-price contract_): payment is unit price
  × quantity actually built and measured. Used here.
- **Löpande räkning** (_cost reimbursable_): actual costs plus a fee (**arvode**), sometimes with a
  **riktpris** (_target price_) and a shared saving/overrun (**incitament**).
- **Partnering / samverkan** (_collaborative contracting_): open-book cooperation between B and E,
  usually on löpande räkning with a target cost.

## Money

- **À-pris** (_unit price_): price per unit of measure (m, m², m³, st, tim) in the mängdbeskrivning.
- **Mängd** (_quantity_); **reglerbar mängd** (_adjustable quantity_): a quantity that will be settled
  on the actual amount built (AFC.612), with an agreed unit price for over- and under-runs.
- **Anbudssumma** (_bid sum_); **kontraktssumma** (_contract sum_): the bid sum once accepted;
  **slutsumma** (_final account_) after all adjustments.
- **Timpris / prisbilaga** (_hourly rates / price annex_): rates for labour and machines used to price
  extra work.
- **ÄTA-arbeten** (_Ändrings-, Tilläggs- och Avgående arbeten_; changes, additions and omissions,
  AFC.23): work that differs from the contract. AB 04 chapter 2 governs what B may order and chapter 6 how it
  is priced (AFC.611). The most common source of disputes.
- **Indexreglering** (_index adjustment_, AFC.614): prices are adjusted for inflation using a construction
  cost index (typically **Entreprenadindex** from SCB, per **E 84** or similar). Used here.
- **Betalningsplan** (_payment schedule_, AFC.622): instalments tied to dates or milestones.
- **Fakturering** (_invoicing_, AFC.624); **dröjsmålsränta** (_late-payment interest_, AFC.625).
- **Förskott** (_advance payment_, AFC.623).
- **Säkerhet** (_security, bond_, AFC.631): a bank guarantee or parent-company guarantee that E provides
  to B, typically 10 % of the contract sum during execution and less during the warranty period.
- **Innehållen betalning** (_retention_): money B holds back until something is fixed or delivered.
- **Vite** (_liquidated damages, penalty_, AFC.51): a pre-agreed sum E pays B, most often
  **förseningsvite** (_delay damages_, AFC.511), typically an amount per started week of delay. **Övriga viten** (AFC.512)
  cover other breaches (e.g. missing ID06 registration).
- **Skadestånd** (_damages_): compensation for actual loss, usually capped or excluded where a vite applies.
- **Försäkring** (_insurance_, AFC.54): E's contractor's all-risk and liability insurance.
  **Byggherreansvarsförsäkring** (_developer's liability insurance for environmental damage_, AFC.544).
- **F-skatt** (_F-tax certificate_): proof that a company handles its own tax and social charges. Public
  clients check it, VAT registration and tax debts during the contract (AFC.115).

## Time

- **Tidplan** (_schedule_, AFC.41): E's programme; B often requires a specific format and updates.
- **Igångsättningstid** (_commencement date_, AFC.42).
- **Deltid** (_intermediate deadline, milestone_, AFC.44): a part that must be finished earlier.
- **Färdigställandetid** (_completion date_, AFC.45): the date by which the works must be finished and
  approved at the final inspection.
- **Tidsförlängning** (_extension of time_): E's right to more time, for example for ÄTA, B's delay or
  unusual weather (AB 04 4:3).
- **Arbetstider** (_working hours_, AFC.132): permitted hours on site, often limited by noise rules.
- **Garantitid** (_warranty period_, AFC.471): under AB 04 the default is 5 years for workmanship from
  the approved final inspection. **Särskild varugaranti** (_special product warranty_, AFC.472) covers
  specific items (e.g. plants, luminaires), often with a different length.
- **Ansvarstid** (_liability period_): the period after the warranty when E is still liable for
  defects caused by negligence (10 years under AB 04).

## Inspection, defects and handover

- **Besiktning** (_inspection_, AFC.7 / AB 04 chapter 7): a formal procedure led by the
  **besiktningsman**, resulting in a written **utlåtande** (_inspection report_).
  - **Förbesiktning** (_pre-inspection_): of parts that will be hidden or before a part is used.
  - **Slutbesiktning** (_final inspection_, AFC.713): if passed, the works are **godkänd** (_approved_)
    and **överlämnad** (_handed over_) to B; the warranty period starts.
  - **Efterbesiktning** (_follow-up inspection_, AFC.716): checks that remarks have been fixed.
  - **Garantibesiktning** (_warranty inspection_, AFC.714): at the end of the warranty period.
  - **Särskild besiktning** (_special inspection_): a one-off during the warranty period.
  - **Överlåtelsebesiktning**: the private property-sale inspection; not an AB 04 term.
- **Fel** (_defect_): a deviation from the contract; **väsentligt fel** (_material defect_) stops the
  works from being approved.
- **Avhjälpande** (_remedy_): E's duty to fix defects at its own cost.
- **Entreprenörens kontroll / egenkontroll** (_contractor's self-inspection_, AFC.226): E checks its own
  work against a **kontrollplan** and documents it.
- **Beställarens kontroll** (AFC.36): B's own checks (kontrollant, sampling); they do not reduce E's
  responsibility.
- **Kvalitetsplan / miljöplan** (_quality / environmental plan_, AFC.2222): E's project-specific plans
  showing how it meets the requirements.
- **Avvikelse** (_deviation, non-conformance_, AFC.27): E must notify B of errors found in the documents.
- **Uppmätning** (_measurement_, AFC.39): how built quantities are measured for payment in a mängdkontrakt.
- **Dagbok** (_site diary_, AFC.38).
- **Startmöte / byggmöte** (_kick-off meeting / site meetings_, AFC.331, AFC.333).
- **Hävning** (_termination_, AFC.8 / AB 04 chapter 8): ending the contract for serious breach.
- **Tvistelösning** (_dispute resolution_, AFC.9): **allmän domstol** (court) or **skiljeförfarande**
  (arbitration); AB 04 sets value limits for which applies.

## Work environment and site rules

- **AML, Arbetsmiljölagen** (_Work Environment Act_) and **AFS** (_Swedish Work Environment Authority
  regulations_). The byggherre carries the work environment responsibility during planning and
  execution, and may hand it to E by contract (**överlåtelse av byggherreansvar**, AFC.183).
- **BAS-P, Byggarbetsmiljösamordnare för planering och projektering** (_coordinator for design
  phase_, AFC.1832).
- **BAS-U, Byggarbetsmiljösamordnare för utförande** (_coordinator for construction phase_, AFC.1833),
  usually assigned to E in a generalentreprenad.
- **Arbetsmiljöplan, AMP** (_construction site health and safety plan_, AFC.1831): drafted by BAS-P,
  completed by BAS-U. Here documents 13.22 and 13.23.
- **Förhandsanmälan** (_prior notice_): notice to Arbetsmiljöverket for larger projects.
- **ID06**: the construction industry's ID card and attendance-registration system (AFC.343–344).
- **Elektronisk personalliggare** (_electronic staff register_, AFC.345): legally required record of who
  is on site, checked by Skatteverket.
- **TA-plan, trafikanordningsplan** (_traffic management plan_): how traffic is routed and signed around
  the works; approved by the road authority.
- **Heta arbeten** (_hot work_, AFC.551): welding, cutting and similar work requiring a fire-safety
  permit holder (**tillståndsansvarig**).
- **Skydds- och säkerhetsföreskrifter** (_safety regulations_, AFC.14), e.g. near power cables.
- **ESA, Elsäkerhetsanvisningarna** (_electrical safety instructions_): industry rules for work on or
  near electrical installations (relevant here for the lighting and the transmission cables, see
  document 13.9).
- **Arbetsområde** (_works area_, AFC.12): the area E may use; boundaries are shown on a drawing.
  **Etablering** (_site establishment_): huts, fences, storage. **Upplag** (_stockpile, storage area_)
  for soil and materials (documents 13.5, 13.6).
- **Syn** (_survey of condition_, AFC.122, AFC.531): a documented check of existing buildings and roads
  before work starts, to settle later damage claims.

## Permits and environment

- **Miljöbalken, MB** (_Environmental Code_). Relevant parts:
  - **Biotopskydd** (_habitat protection_, MB 7 kap. 11 §): stone walls (**stenmurar**), clearance
    cairns (**odlingsrösen**, piles of field stones from historic farming), tree avenues and similar
    features in farmland are protected. Removing them needs a **dispens** (_exemption_) from the
    Länsstyrelsen (here `13.21` and `Eka 3-3 3-6 Dispens odlingsröse.pdf`).
  - **Vattenverksamhet** (_water operations_, MB 11 kap.): works in water or that change groundwater
    may require a permit or notification (document 13.8 states B's position).
- **Tillstånd** (_permit_, AFC.161), **anmälan** (_notification_, AFC.171), **överenskommelse**
  (_agreement_ with land or network owners, AFC.163).
- **Detaljplan** (_zoning plan_): the municipal plan that allows the industrial area. **Bygglov**
  (_building permit_) and **marklov** (_land works permit_) apply to buildings and major terrain changes.
- **Miljökrav / klimatkrav** (_environmental / climate requirements_, AFC.223–AFC.224): e.g. machine
  emission classes, fuels, CO₂e limits for materials such as concrete and steel.
- **Massor / masshantering** (_soil masses / earth management_): excavated material; reuse versus
  disposal, and whether it is contaminated (**förorenad mark**).
- **Transmissionsnätet** (_the national high-voltage grid_): cables in the ground near the site come with
  restrictions on what work is allowed close to them (document 13.10).

## Civil works vocabulary (mark, VA, el)

- **Anläggning** (_civil engineering works_): roads, pipes, ground. **Hus** = buildings.
- **Mark** (_ground works, landscaping_): earthworks, paving, planting.
- **Schakt** (_excavation_), **fyllning** (_fill_), **återfyllning** (_backfill_), **packning**
  (_compaction_), **terrass** (_formation level_: the surface of the prepared ground under the road).
- **Överbyggnad** (_pavement structure_): the layers above the formation: **förstärkningslager**
  (_sub-base_), **bärlager** (_base course_), **slitlager** (_wearing course_, the top asphalt).
  Here the slitlager is excluded from the contract (AFC.114, **undantagna arbeten**).
- **Beläggning** (_surfacing, asphalt_), **kantsten** (_kerb_), **gång- och cykelväg, GC-väg**
  (_footpath and cycle track_).
- **Geoteknik** (_geotechnics_): soil types, bearing capacity, settlement, groundwater; **sättning**
  (_settlement_), **grundvatten** (_groundwater_), **berg** (_rock_), **lera** (_clay_), **morän** (_till_).
- **VA, vatten och avlopp** (_water and sewer_):
  - **Dricksvatten / vattenledning** (_potable water main_), **spillvatten** (_foul sewage_),
    **dagvatten** (_stormwater_).
  - **Ledning** (_pipe, line, cable_), **ledningsgrav** (_pipe trench_), **brunn** (_manhole, gully_).
  - **Pumpstation** (_sewage pumping station_, document 13.15).
  - **Tryckstegringsstation** (_booster station_: raises water pressure, documents 13.17–13.18).
  - **Servisledning** (_service connection_ to a plot), **förbindelsepunkt** (_connection point_).
- **Belysning** (_street lighting_): **stolpe** (_pole_), **armatur** (_luminaire_), **kabel**,
  **belysningscentral / tändcentral** (_lighting control cabinet_).
- **Vägmärke** (_road sign_), **vägmarkering** (_road marking_).
- **Växter, plantering, skötsel** (_plants, planting, maintenance_): see the växtförteckning and
  skötselplan.
- **Rivning** (_demolition_), **röjning** (_clearance_), **avtäckning** (_topsoil stripping_).

## Abbreviation index

| Abbr.       | Swedish                                          | English                                         |
| ----------- | ------------------------------------------------ | ----------------------------------------------- |
| AB 04       | Allmänna bestämmelser … 2004                     | General conditions, build-only                  |
| ABK 09      | Allmänna bestämmelser för konsultuppdrag         | General conditions, consultants                 |
| ABT 06      | Allmänna bestämmelser för totalentreprenader     | General conditions, design-build                |
| AF          | Administrativa föreskrifter                      | Administrative regulations                      |
| AMA         | Allmän material- och arbetsbeskrivning           | General materials and workmanship specification |
| AML         | Arbetsmiljölagen                                 | Work Environment Act                            |
| AMP         | Arbetsmiljöplan                                  | Health and safety plan                          |
| B / E       | Beställare / Entreprenör                         | Client / Contractor                             |
| BAS-P/BAS-U | Byggarbetsmiljösamordnare planering/utförande    | Work environment coordinator design/execution   |
| ESA         | Elsäkerhetsanvisningar                           | Electrical safety instructions                  |
| ESPD        | Europeiskt enhetligt upphandlingsdokument        | European Single Procurement Document            |
| FFU         | Förfrågningsunderlag                             | Tender documents                                |
| GC-väg      | Gång- och cykelväg                               | Footpath and cycle track                        |
| KFU         | Kompletterande förfrågningsunderlag              | Tender addendum                                 |
| LOU         | Lagen om offentlig upphandling                   | Public Procurement Act                          |
| LUF         | Lagen om upphandling inom försörjningssektorerna | Utilities Procurement Act                       |
| MB          | Miljöbalken                                      | Environmental Code                              |
| MER         | Mät- och ersättningsregler                       | Measurement and payment rules                   |
| MF          | Mängdförteckning                                 | Bill of quantities                              |
| MUR         | Markteknisk undersökningsrapport                 | Ground investigation report (factual)           |
| PM          | Promemoria                                       | Memo, report                                    |
| RA          | Råd och anvisningar                              | Guidance (companion to AMA)                     |
| rev.        | Revidering                                       | Revision                                        |
| TA-plan     | Trafikanordningsplan                             | Traffic management plan                         |
| TB          | Teknisk beskrivning                              | Technical specification                         |
| UE          | Underentreprenör                                 | Subcontractor                                   |
| VA          | Vatten och avlopp                                | Water and sewer                                 |
| ÄTA         | Ändrings-, tilläggs- och avgående arbeten        | Variations (changes, additions, omissions)      |

Not every abbreviation in a package is defined in its AF. For example `13.20 Bilaga 2-FSA-tabell` is
listed without an expansion; read the document itself before assuming a meaning.

## How these terms map to the codebase

| Domain term                      | In the code                                                                     |
| -------------------------------- | ------------------------------------------------------------------------------- |
| FFU document number (`09.1`)     | `SectionCode` in `src/domain/FfuDocument.ts`; documents of kind `section`       |
| Ändrings-PM, KFU round (`KFU 2`) | `kind: 'changeMemo'`, `code: 'KFU 2'`                                           |
| Revision (`rev. 2025-05-13`)     | `revisedOn: IsoDate`; `revisionKey` groups revisions of the same document       |
| Newest revision wins             | `latestRevisions`: answers should cite the latest revision, not superseded ones |
| Övriga handlingar, unnumbered    | `kind: 'other'` (e.g. the dispensation PDF without a section number)            |
| Citation (file + page)           | `src/domain/Citations.ts`; eval cases name the expected file and page           |

Two domain rules worth keeping in mind when working on retrieval and prompts:

1. **Precedence**: if two documents disagree, the lower FFU number generally prevails, and a KFU or a
   newer revision prevails over what it replaces. A good answer notices the conflict and says which
   document governs.
2. **AMA codes are stable keys**: questions about warranty, penalties, insurance or inspection map to
   fixed AF headings (AFC.47, AFC.51, AFC.54, AFC.7) in every package, which makes them good retrieval
   anchors and eval cases.
