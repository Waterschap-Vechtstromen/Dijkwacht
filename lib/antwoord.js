// The JSON answers of the functions. An error always has a message for the user in the field "fout".

export const json = (status, body) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });

export const fail = (status, fout, extra = {}) => json(status, { fout, ...extra });
