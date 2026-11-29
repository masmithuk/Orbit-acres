# UAT2: Market fixes + Deliveries Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:subagent-driven-development.

**Goal:** Fix crop-buying confusion and the placement UX; add supplier deliveries with visible lead times.
**Spec:** docs/superpowers/specs/2026-11-29-space-farm-design.md (Addendum UAT round 2)

## Global Constraints
Same as the MVP plan: pure core, config-only numbers, determinism, 375px mobile-first, 44px controls, `npm run check` CHECK PASS including e2e.

### Task 1: Market fixes + inline action panel
- Core: `buy` fails `{ok:false,'Not for sale'}` for crop goods (CropId). Test it.
- UI marketPanel: sections Seeds / Parts / Produce (sell). Produce rows show sell controls only.
- UI: replace the fixed bottom-sheet with an inline `<section data-testid="tile-panel">` directly under the map, showing the selected tile's title, actions, hp, and blocked reasons. Highlight the selected tile (`.tile.selected`, 2px accent outline). Selection persists across re-renders until another tile is tapped or an action runs. While a battle runs, the panel hides.
- unusableReasons: when the tile is cleared and the player holds a crop but no plantable seed → "Buy seeds to plant (crops can only be sold)".
- Tests: core not-for-sale test; contextActions reason test. Update the e2e smoke to use the panel.

### Task 2: Deliveries core
- config.suppliers: `[{id:'kepler',name:'Kepler Depot',days:1,priceMult:1.2},{id:'orbital',name:'Orbital Exchange',days:3,priceMult:1},{id:'core',name:'Core Worlds',days:6,priceMult:0.8}]`, plus `type SupplierId`.
- state: `orders: Order[]` with `Order {id:number; good:GoodId; qty:number; supplier:SupplierId; arrivesDay:number; paid:number}`, and `nextOrderId:number`. GameState version becomes 2.
- Action buy gains `supplier: SupplierId`. Unit price = `buyPrice(state, good) × priceMult`. Deduct the total, push an order with `arrivesDay = day + days`, and leave the silo unchanged. Export `quote(state, good, qty, supplier) → {unit,total,arrivesDay}`.
- `siloUsed` includes the in-transit qty. Buy capacity checks use it.
- tick: right after day+1, deliver every order with `arrivesDay <= day` into the silo (even above capacity), remove it, and emit `{kind:'delivery', good, qty, supplier}`. `shouldStop` stops on delivery.
- save: `deserialize` accepts version 1 and migrates it (`orders: []`, `nextOrderId: 1`, version 2). Version 2 is validated (orders array). Unknown versions → 'version'.
- Update every caller and test that uses `buy` (supplier required). Tests: quote math per supplier, reserve + deliver, over-capacity delivery, FF stops on delivery, v1 migration, determinism.

### Task 3: Deliveries UI
- Seeds/Parts rows: a supplier picker (3 chips: name, unit price, "day N"), with the default chip 'orbital'. Buy button "Buy n · total". The confirm dialog reads "Buy n × Name from Supplier for total — arrives day N (in D days). Cash after: X".
- Market tab top: **In transit** list (good, qty, supplier, "arrives day N"), or "Nothing on the way".
- HUD: "📦 N arriving" when orders exist. Ticker/eventText: "📦 Delivered: 5 × Turret kit (Kepler Depot)".
- e2e smoke: buy a turret kit from Kepler, FF until delivery, build the turret from the panel.
