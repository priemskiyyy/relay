/** What they sent, or the field of a form in which it stands. The signature is over the whole form. */
export const readForm = (
  { headers, body }: { headers: Headers; body: string },
  field: string | undefined,
) => {
  const type = headers.get("content-type") ?? "";

  if (
    field === undefined ||
    !type.startsWith("application/x-www-form-urlencoded")
  ) {
    return body;
  }

  return new URLSearchParams(body).get(field) ?? "";
};
