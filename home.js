{
  const icons={"person":"M24 22a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM8 42a16 16 0 0 1 32 0","phone":"M16 5h16a4 4 0 0 1 4 4v30a4 4 0 0 1-4 4H16a4 4 0 0 1-4-4V9a4 4 0 0 1 4-4zM21 37h6","store":"M8 7h32l4 11H4zM8 18v23h32V18M19 41V28h10v13","home":"M5 23 24 7l19 16M10 19v22h28V19M20 41V29h8v12","bag":"M9 15h30l3 27H6zM17 20v-7a7 7 0 0 1 14 0v7","register":"M12 6h24v15H12zM8 28h32l3 14H5zM24 21v7M18 35h12","box":"M24 5 42 14v20l-18 9L6 34V14zM6 14l18 9 18-9M24 23v20","truck":"M4 11h24v23H4zM28 19h9l7 8v7H28M9 38a4 4 0 1 0 8 0 4 4 0 1 0-8 0M32 38a4 4 0 1 0 8 0 4 4 0 1 0-8 0","tag":"M6 6h18l18 18-18 18L6 24zM14 16a2 2 0 1 0 4 0 2 2 0 1 0-4 0","sync":"M8 20a17 17 0 0 1 31-5M40 6v10H30M40 28a17 17 0 0 1-31 5M8 42V32h10"};
  const parts={"omni":[[["phone","Order online","The customer picks same-day delivery."],["store","A store packs it","It comes from a nearby store's stock."],["home","At the door that day","A courier brings it from the store."]],[["phone","Order online","The customer picks a store close by."],["store","The store sets it aside","Staff pull it from their own shelves."],["bag","Collect it","The customer picks it up when ready."]],[["phone","Order online","The customer picks standard delivery."],["store","A store ships it","One that has the item in stock."],["home","Delivered home","A carrier takes it from the store."]],[["phone","Order online","The item is not at the chosen store."],["truck","Sent to that store","It travels there from elsewhere."],["bag","Collect it","The customer picks it up on arrival."]]],"store":[[["register","Item scanned","The POS looks up the item and its price."],["person","Loyalty at checkout","Members are looked up. New ones sign up on the spot."],["bag","Payment taken","The sale posts and the stock count updates."]],[["sync","Every movement posts","Sales, receipts and transfers, as they happen."],["tag","On-hand by store","One count per item, per location."],["phone","Open to omnichannel","Online orders see what a store can fulfill."]],[["box","Order raised","A purchase order or a transfer order."],["truck","In transit","The shipment is tied to its order."],["store","Received in store","Staff scan it in and on-hand goes up."]],[["store","Transfer or return","To another store, or back to the warehouse."],["box","Picked and scanned","On-hand goes down at this store."],["truck","Received elsewhere","The next location scans it in."]]]};
  document.querySelectorAll('.part').forEach(part=>{
    const buttons=[...part.querySelectorAll('.modes button')], stops=[...part.querySelectorAll('.stops li')];
    buttons.forEach((button,i)=>button.addEventListener('click',()=>{
      buttons.forEach(x=>x.setAttribute('aria-pressed',x===button));
      stops.forEach((li,k)=>{
        const [icon,title,text]=parts[part.dataset.part][i][k];
        li.querySelector('path').setAttribute('d',icons[icon]);
        li.querySelector('b').textContent=title;
        li.querySelector('span').textContent=text;
      });
    }));
  });
}
