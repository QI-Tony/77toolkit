self.onmessage = ({data:{source, pattern, flags}}) => {
  try {
    const matches = [];
    let truncated = false;
    for (const match of source.matchAll(new RegExp(pattern, flags))) {
      if (matches.length === 500) { truncated = true; break; }
      const row = Array.from(match);
      row.index = match.index;
      matches.push(row);
    }
    self.postMessage({matches, truncated});
  } catch (error) { self.postMessage({error:error.message}); }
};
