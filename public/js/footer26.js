// Look only (17 Dec 2026): one shared footer so every page ends the same way.
(() => {
  if (document.querySelector('footer.f26') || document.documentElement.classList.contains('in-app') || /tracker/.test(location.pathname)) return;
  const f = document.createElement('footer');
  f.className = 'f26';
  const links = [['/', 'Decks'], ['/find.html', 'Find a card'], ['/find-deals.html', 'Deals'], ['/find-sealed.html', 'Sealed'], ['/wishlist.html', 'Wishlist'], ['/guide.html', 'Guide'], ['/tracker.html', 'Game tracker']];
  f.innerHTML = '<div class="wrap"><p class="f26-brand">Commander Deckbuilder</p><nav aria-label="All pages">' +
    links.map(([h, t]) => `<a href="${h}">${t}</a>`).join('') +
    '</nav><p class="f26-note">Deck numbers from EDHREC. Card images and prices from Scryfall. Magic: The Gathering cards belong to Wizards of the Coast.</p></div>';
  (document.querySelector('body > main:last-of-type') || document.body.lastElementChild).after(f);
})();
