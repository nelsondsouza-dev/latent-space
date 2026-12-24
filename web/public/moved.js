// The word explorer used to open at the home address, and people share links to it. A link that carries a word, a model or a
// view goes on to the explorer's own page unchanged. The home page's own sections (#maps, #play) stay here.
{
  const shared = new URLSearchParams(`${location.hash.split('#').at(-1)}&${location.search.slice(1)}`);
  if (['m', 'vs', 'layer', 'w', 'v'].some((key) => shared.get(key))) location.replace(`/explore.html${location.search}${location.hash}`);
}
