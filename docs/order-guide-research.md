# Churrascaria meat order guide: research notes

Prepared 3 Dec 2026 (America/Los_Angeles) for the 16 meats on the Rodizio Churrasco menu ($69.95, includes feijoada and the market table).
Everything marked **estimate** must be replaced with the restaurant's own invoices. The numbers behind the demo's defaults live in
[`src/lib/meats.ts`](../src/lib/meats.ts).

## 1. Order guide name mapping

IMPS = USDA Institutional Meat Purchase Specifications; NAMP = North American Meat Institute's Meat Buyer's Guide. The two use the same item numbers.
Prices are **estimated delivered $/lb** (USDA FOB-plant figures plus a distributor margin, or public listings); the USDA figure is shown so you can see the base.
Yield = edible cooked weight per as-purchased lb (trim + bone + cook loss).

| Menu name | What it is | Order guide name | IMPS | Typical pack / case | Grade | Est. $/lb (range) | USDA FOB base | Yield |
|---|---|---|---|---|---|---|---|---|
| Picanha | Sirloin cap | Beef, Top Sirloin Cap (Coulotte), Fat-On | **184D** | Vac-pack caps 2-4 lb; 20 lb case | Choice (Prime for premium) | $12 ($9-15) | no print (184B $6.92) | 67% |
| Filet Mignon | Tenderloin | Beef, Tenderloin, Full, Side Muscle On, Defatted (PSMO) | **189A** | 5-6 lb pieces; ~20 lb case | Choice | $18.50 ($16.50-21) | $16.49 | 62% |
| Beef Ancho | Ribeye | Beef, Ribeye Roll, Lip-On, Boneless | **112A** | 9-11 lb pieces; ~20 lb case | Choice | $17.75 ($15.50-20) | $16.51 (109E bone-in $14.11) | 64% |
| Fraldinha | Bottom sirloin flap (or flank) | Beef, Bottom Sirloin Butt, Flap, Boneless | **185A** (flank 193) | 1-3 lb pieces; ~20 lb case | Choice | $8.25 ($7.50-9.50) | $7.46 (flank 193: $5.79) | 66% |
| Alcatra | Top sirloin | Beef, Top Sirloin Butt, Boneless | **184** | 8-12 lb pieces; ~24 lb case | Choice | $5.50 ($5-7) | $4.85 | 67% |
| Carne com Alho | Garlic beef | Top Sirloin Butt, Boneless (garlic-seasoned in house) | **184** | as above | Choice | $5.50 | $4.85 | 67% |
| Parmesan Beef | Parmesan-crusted beef | Top Sirloin Butt, Boneless (crusted in house) | **184** (alt 185C/185B) | as above | Choice | $5.50 | $4.85 (185C $4.66) | 67% |
| Beef Ribs | Plate ribs (costela) | Beef, Short Plate, Short Ribs, Trimmed, Bone-In | **123A** (alt 124) | slabs, weight as specified; ~30 lb case | Choice | $7.75 ($7-9) | $7.06 | 38% |
| Pork Ribs | St. Louis style | Pork, Spareribs, St. Louis Style | **416A** (alt 422) | 2-3 or 3-4 lb slabs; ~35 lb case | Fresh | $2.60 ($2.30-3.30) | $2.04 | 45% |
| Linguica | Brazilian pork sausage | Sausage, Pork, Linguica (Calabresa), Smoked | none | 5 or 10 lb case of links | n/a | $6.50 ($4.50-9.15) | n/a | 63% |
| Lombo de Porco com Queijo | Parmesan pork loin | Pork, Loin, Boneless, Center-Cut, 11 Ribs | **414** (alt 413) | 6-9 lb pieces; ~30 lb case | Fresh | $2.40 ($1.90-3.00) | n/a (see note) | 62% |
| Frango com Bacon | Bacon-wrapped chicken | Chicken, Thigh or Breast, Boneless Skinless + Bacon, Layout 14/16 | none | 40 lb case chicken; 15 lb case bacon | Grade A | $3.10 blended ($2.60-4.00) | thigh $1.57, breast $1.16 | 70% |
| Coxa de Frango | Drumstick | Chicken, Drumstick, Fresh, Bone-In, Skin-On | none | 40 lb case | Grade A | $1.25 ($0.95-1.70) | $0.58 | 46% |
| Perna de Cordeiro | Leg of lamb | Lamb, Leg, Boneless, Tied | **234** (alt 233A bone-in, 233C/D semi-boneless) | 7-9 lb pieces; ~20 lb case | Choice or imported | $11.50 ($9.50-13) | $10.05 (233A $6.61) | 61% |
| Costela de Cordeiro | Lamb chops | Lamb, Rack, Chined (cut to chops) | **204A** (alt 204, 204C frenched, 209A breast ribs) | 2.5-4.5 lb racks; 20 lb case | Imported or USDA | $19 ($16-23) | $17.99 (204 medium $14.41; 204C $29.56; 209A $9.88) | 48% |
| Grilled Shrimp | Shrimp | Shrimp, White, Raw, P&D, Tail-On, 21/25, IQF | none | 5 x 2 lb = 10 lb case | count size | $9.50 ($7.40-12) | n/a | 82% |

### Decisions and what churrascarias typically do

* **Picanha is IMPS 184D**, "Loin, Top Sirloin Butt, Cap (IM)", the biceps femoris seamed off the top sirloin butt. IMPS itself says it is sometimes called the coulotte. Keep the fat cap on: it is part of the cut and renders on the fire. Fogo de Chao describes picanha as the "prime part of the top sirloin."
* **Filet mignon** is the tenderloin. 189A is the full tenderloin, side muscle on, defatted. "PSMO" (peeled, side muscle on) is the trade term for a 189A with the silverskin peeled off; it costs a little more and trims less. 190/190A is side muscle off.
* **Beef ancho** is the ribeye. Fogo de Chao serves a *bone-in* ancho (109E, rib, ribeye, lip-on, bone-in), so a restaurant that wants that look should price 109E; 112A (boneless, lip-on) is the common order-guide item and is what this tool uses.
* **Fraldinha**: Fogo de Chao lists it as **bottom sirloin**; Texas de Brazil describes fraldinha and maminha as coming from the flank / bottom-sirloin area and serves flank steak. In US order guides the usual pick is **bottom sirloin flap, 185A**; plain **flank steak, 193**, is cheaper ($5.79 vs $7.46 FOB) and is the common substitute. Maminha is tri-tip, **185C**.
* **Alcatra** is top sirloin: **184, top sirloin butt, boneless** (Fogo: "Alcatra, top sirloin").
* **Garlic beef and parmesan beef** are seasonings and crusts, not separate cuts. Most houses run them from the same **top sirloin butt (184)** as alcatra; Texas de Brazil also serves garlic picanha. Cheaper bases are tri-tip 185C or ball tip 185B. The demo prices them at the alcatra price and does not include garlic or cheese.
* **Beef ribs (costela)**: a churrascaria rib is a slow-grilled *plate* rib, so **short plate short ribs, 123A** (or untrimmed 123) is the typical order. **Back ribs, 124** (the bones left when a ribeye is boned out; seven ribs, no chine) are far cheaper (USDA stopped printing a price in 2020; historically ~17% of the ribeye price, retail ads median $4.99/lb) but carry little meat, so yield is only ~28% edible versus ~38% for 123A. Compare cost per *cooked* lb, not per purchased lb. Texas de Brazil's own description is that Brazilian costela includes both the ribs and the plate ribs.
* **Pork ribs**: **St. Louis style, 416A** (sternum, lower cartilage and flank removed). Baby backs are **422** (loin back ribs). Untrimmed spareribs are 416.
* **Parmesan pork loin**: **414** pork loin, center-cut, 11 ribs, boneless ("short cut") or **413** whole boneless loin ("long cut"). Fogo calls it "lombo" and Texas de Brazil serves parmesan-crusted pork loin chops, which come from the same muscle. The USDA pork report prints bone-in trimmed loins, not boneless 413/414, so the price is an estimate.
* **Chicken**: a boneless **thigh** stays juicier on a skewer and costs more than breast per lb ($1.57 vs $1.16 FOB); Texas de Brazil serves bacon-wrapped chicken *breast* medallions. Either way the order guide has two lines (chicken and bacon). The demo carries one blended price, about 85% chicken at $2.60 plus 15% bacon at $6.00 by weight. Bacon for wrapping is usually layout/layflat 14/16 or 15/17 slices per lb, 15 lb case.
* **Drumsticks** are an ordinary fresh 40 lb case; the cost driver is bone loss (about 46% edible).
* **Leg of lamb**: **234** boneless leg is the easy-to-carve spec; **233A** (bone-in, trotter off) is cheaper per purchased lb ($6.61 vs $10.05 FOB) but yields about 45% instead of 61%. Texas de Brazil serves whole legs sliced by the gaucho.
* **Lamb chops (menu: Costela de Cordeiro)**: your menu pairs the Portuguese name for lamb ribs with "lamb chops". Chops come from the **rack, 204** (204A split and chined; 204C/204D frenched cost roughly double). Imported frozen racks (Australia and New Zealand), 20 lb cases, are the usual restaurant buy. If the dish is meant to be lamb *breast ribs* (the literal Brazilian costela de cordeiro), the spec is **209/209A** and costs about half as much per lb with lower yield.
* **Shrimp**: P&D (peeled and deveined) tail-on, raw, IQF, usually bought in 5 x 2 lb bags. **21/25** per lb is the cost-controlled skewer size; **16/20** gives a bigger bite and often costs more per lb in the public listings found. Check the net weight: IQF glaze can be 10-20% of the labeled weight.
* **Linguica**: no IMPS number applies. Brazilian-style linguica / calabresa is sold smoked (fully cooked) or fresh, in 5 or 10 lb cases from Brazilian importers. Linguica is also a Portuguese pork sausage, so specify "Brazilian."

## 2. How much do guests eat? Defaults used

The claim "about 1 to 1.5 lb of cooked meat per rodizio guest" was checked against what could be found. It is **at the high end**, not typical:

| Source | Finding |
|---|---|
| Wiltuschnig and Borba, XI Congresso Brasileiro de Custos (2004), case study of a southern-Brazil "espeto corrido" rodizio (Table 7) | **0.700 kg raw and 0.470 kg cooked per person** (about 1.54 lb raw, 16.6 oz cooked); overall cooking loss 32.93% |
| Controle na Mao (Brazil, Jan 2026) | plan **400-500 g of meat per adult** (14-18 oz), 500-600 g for long events or mostly male groups |
| Miss Vickie per-person calculator (Mar 2026, a calculator site, lower reliability) | average guest **12-16 oz** cooked, hearty 18-22 oz, big eater 24-30 oz |
| Nation's Restaurant News (2007), consultant Chris Tripoli | consultant says it is hard to run a **food cost below 40-42%** with a menu of high-quality proteins, offset by high volume (that is total food cost, not just meat) |

Default in the demo: **16 oz (1.0 lb) cooked per guest**, editable. Real consumption varies by lunch vs dinner, guest mix, how much of the market table they fill up on, and how fast the gauchos serve. The monthly counts in the tool calculate your actual oz per guest. A raw-to-cooked figure of about 1.5-1.7 lb purchased per guest is consistent with the Brazilian study.

Default mix (share of total cooked meat): picanha 14, alcatra 9, fraldinha 8, beef ribs 8, garlic beef 7, filet 6, ancho 6, linguica 6, frango bacon 6, pork ribs 5, lombo 5, drumstick 5, shrimp 5, leg of lamb 4, parmesan beef 3, lamb chops 3. This is a **starting guess** informed by the Brazilian study's mix (picanha ~9%, alcatra ~9%, costela ~20% by raw weight, linguica ~8%) and the US menus; replace it with your own history (the History section can compute it from counts).

## 3. Yields

"Yield" here is edible cooked weight / as-purchased weight. The USDA Food Buying Guide figures are *lean-only, fat trimmed to 1/4 inch*, so they are conservative for fatty churrasco cuts that are served with their fat; the Brazilian study measures cook loss only.

| Meat | USDA Food Buying Guide, 1 lb AP = | Brazilian study cook loss | Used |
|---|---|---|---|
| Top sirloin (alcatra, garlic, parmesan) | beef round top, cap off 0.67 lb | alcatra 26.9% loss | 67% |
| Picanha | (sirloin; no cap entry) | picanha 28.6% loss | 67% (about 7% trim + 28% cook loss; an Australian butcher guide, Meat Online, cites 70-75% overall) |
| Tenderloin | tenderloin steak, side muscle on, defatted 0.75 lb | mignon 23.7% loss | 62% (adds PSMO peeling and chain trim) |
| Ribeye | ribeye 0.63 lb | | 64% |
| Fraldinha / flank | flank steak 0.67 lb (0.73 practically free of fat); tri-tip 0.68 lb | | 66% |
| Beef ribs | not listed | costela c/ osso 32.2% loss (cooked weight includes bone) | 38% edible |
| Pork ribs | not listed | | 45% edible (estimate) |
| Linguica | pork sausage 0.47 lb (drained lean only) | linguicinha 36.7% loss | 63% |
| Pork loin | boneless 1/4 in. trim 0.58 lb; practically free of fat 0.64 lb | lombinho 29.5% loss | 62% |
| Chicken, boneless | boneless 0.70-0.73 lb | | 70% |
| Drumstick | with skin 0.41-0.49 lb meat | | 46% |
| Lamb leg, boneless | 0.61 lb | | 61% |
| Lamb chops | 0.46 lb | | 48% (rack after trim) |
| Shrimp | | | 82% (estimate) |

These are starting points. A yield test on your own cuts (weigh as purchased, trimmed, and carved) beats any table. If your gauchos plate the end cuts or the bone, adjust.

## 4. Wholesale price sources (all dated 2026)

USDA AMS prices are **FOB plant, in $ per cwt (100 lb)**, so divide by 100 for $/lb. Delivered prices from a broadline or meat purveyor are typically 10-25% higher and vary by account, volume and region.

* **Beef, Choice, 27 Nov 2026**, National Weekly Boxed Beef Cutout and Boxed Beef Cuts - Negotiated Sales (LM_XB459): 189A tenderloin trimmed heavy $1,649.28; 112A ribeye heavy $1,651.16; 109E ribeye lip-on bone-in $1,411.46; 184 top butt boneless $484.75; 184B center-cut $691.91; 185A bottom sirloin flap $745.81; 185B ball tip $457.37; 185C tri-tip $465.92; 193 flank steak $578.64; 123A short plate short rib $705.57. No 184D print. <https://www.ams.usda.gov/mnreports/ams_2461.pdf>
* **Pork, 2 Dec 2026**, National Daily Pork Report FOB Plant (LM_PK602, afternoon): St. Louis spareribs vac $203.72; backribs 2.0#/up $246.15; trimmed spareribs $143-147; 1/4 trimmed loin vac $71.92; bone-in center-cut loin $122.90-127.68. <https://www.ams.usda.gov/mnreports/ams_2498.pdf>
* **Lamb, 2 Dec 2026**, National 5-Day Rolling Average Boxed Lamb Cuts (LM_XL500): 234 leg boneless tied $1,005.15; 233A leg trotter-off $660.65; 204 rack 8-rib medium $1,441.07; 204A rack chined $1,799.52; 204C frenched $2,955.95; 209A ribs breast bones off $988.33. <https://www.ams.usda.gov/mnreports/ams_2648.pdf>
* **Chicken, week of 23-27 Nov 2026**, USDA Weekly National Chicken Report: boneless skinless breast $1.1591/lb; boneless skinless thighs $1.5700/lb; drumsticks $0.5771/lb; bulk leg quarters $0.5281/lb. <https://www.ams.usda.gov/mnreports/ams_3646.pdf>
* **Beef back ribs (124)**: not in the USDA report since Feb 2020; historically ~17% of the heavy ribeye price; 2026 retail ad median $4.99/lb. <https://meatread.com/learn/beef-back-ribs-price>
* **Picanha / coulotte listings**: BoxNCase USDA Choice coulotte (picanha), fat-on, 20 lb case $594.50 ($29.73/lb, small-lot online price, likely well above a broadline contract price). <https://www.boxncase.com/products/boxncase-usda-choice-beef-coulottes-picanha-fat-on-20-lb> US Foods Chef'Store carries "Swift Culotte Choice Beef Top Sirloin 184D" (price shown only after choosing a store). <https://www.chefstore.com/p/swift-culotte-choice-beef-top-sirloin-184d_6908909/> The $12/lb default is a judgment between the USDA 184B cutout and these listings; **get a real quote**.
* **Shrimp**: Prairie Food Service 21/25 P&D tail-on raw, 10 lb (5 x 2 lb), $73.91 ($7.39/lb) <https://www.prairiefoodservice.com/product-page/shrimp-21-25-p-d-raw-tail-on-10-lb>; Coast Foods 16/20 P&D tail-on, 5 x 2 lb, $87.90 ($8.79/lb) <https://www.coastfoodandsupplies.com/product-page/16-20-shrimp-peeled-and-deveaned-5x2lb-tail-on>. Other listings found put 16/20 up to ~$17.58/lb and 21/25 up to ~$10.80/lb.
* **Linguica / calabresa**: Gold Meatus smoked calabresa, 5 lb, $42.99 ($8.60/lb) <https://shop.goldmeatus.com/products/calabresa-fina-defumada-smoked-thin-calabresa-5lbs-pack>; Gourmet Wholesaler smoked linguica, $9.15/lb in a 5 lb pack <https://www.gourmetwholesaler.com/smoked-linguica-sausage-19721>.
* **Bacon**: layflat/layout 14-16 slices/lb, 15 lb cases, listed at $3.20 to $7.78/lb <https://www.harvestbitemarket.com/product/dix-farms-14-16-applewood-bacon-15lb>.
* **Lamb chops / racks**: frozen Australian rib chops ~$17.95/lb in NYC listings <https://www.foodomarket.com/en-us/products/frozen-butchery/frozen-halal-lamb-chops>; frozen rack 20 lb case $404.57 <https://mathysupply.com/product/affco-frozen-lamb-racks-size-16-18-20-lb-case/>.

Not verified: broadline-specific item numbers and contract prices for Sysco, US Foods and Chef's Warehouse are account-specific and not public; use the IMPS number and the order guide name above when you ask your rep for a quote.

## 5. Spec sources (IMPS/NAMP)

* USDA AMS, IMPS Series 100 Fresh Beef: 112A, 123A, 124, 184, 184A-F, 185A-D, 189A, 190, 193. <https://www.ams.usda.gov/sites/default/files/media/IMPS_100_Fresh_Beef%5B1%5D.pdf>
* USDA AMS, IMPS Series 200 Fresh Lamb: 204, 204A-E, 209A, 233A, 233C-D, 234. <https://www.ams.usda.gov/sites/default/files/media/Lamb_IMPS200Series_2022.pdf>
* USDA AMS, IMPS Series 400 Fresh Pork: 410, 413, 414, 416, 416A, 422. <https://www.ams.usda.gov/sites/default/files/media/IMPS_400_Fresh_Pork%5B1%5D.pdf>
* US Foods Meat Buyer's Guide (same spec text). <https://www.usfoods.com/content/dam/usf/pdf/general/Meat-Buyers-guide.pdf>
* Fogo de Chao steak and menu pages (cut names: picanha = top sirloin, fraldinha = bottom sirloin, alcatra = top sirloin, costela = beef ribs, ancho = bone-in ribeye). <https://fogodechao.com/menu/steak/>
* Texas de Brazil, "What are the different types of Brazilian meat?" (picanha variants, flank and fraldinha, costela, parmesan pork loin chops, bacon-wrapped chicken breast, lamb chops and leg). <https://texasdebrazil.com/blog/types-brazilian-meat/>

## 6. Yield and consumption sources

* USDA FNS, Food Buying Guide for Child Nutrition Programs, Section 1 Meats yield table. <https://foodbuyingguide.fns.usda.gov/files/Reports/USDA_FBG_Section1_MeatsAndMeatAlternates_YieldTable.pdf>
* Wiltuschnig, A. and Borba, J. A., "A ampliacao do atendimento num restaurante do tipo rodizio atraves da aplicacao da analise custo/volume/lucro: um estudo de caso," XI Congresso Brasileiro de Custos, 2004. <https://anaiscbc.emnuvens.com.br/anais/article/download/2226/2226/2226>
* Controle na Mao, "Cardapio para churrasco: como montar e calcular o preco," 12 Jan 2026. <https://controlenamao.com.br/blog/cardapio-para-churrasco-como-montar-e-calcular-o-preco/>
* Miss Vickie, "Brasao per person calculator," 26 Mar 2026. <https://missvickie.com/bras-o-serving-calculator/>
* Nation's Restaurant News, "Churrascaria chains carve out a niche in pro-protein markets," 8 Oct 2007. <https://www.nrn.com/emerging-chains/churrascaria-chains-carve-out-a-niche-in-pro-protein-markets>

## 7. Caveats

* Prices are estimates and move weekly. The USDA numbers are a Friday snapshot of negotiated FOB-plant trades, not what a restaurant pays.
* Fogo de Chao's 2015 IPO prospectus reports fiscal 2014 food and beverage costs of $78.3M on $262.3M revenue (29.9%) and prime cost (food, beverage and compensation) of 50.7% of revenue. It is for a mostly full-price prix fixe chain and includes beverages. No pounds-per-guest figure was found in it, so none is used here.
* Mix percentages, the 16 oz default and several yields (pork ribs, shrimp, lamb chops, drumsticks) are judgment-based starting points. Calibrate with a month of counts.
* The tool models the meats only (no market table, feijoada, bar, desserts, charcoal or labor). Meat is the largest part of rodizio food cost, but total food cost will be higher than the meat cost % shown.
