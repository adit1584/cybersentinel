/** Parse part of the request with a Zod schema; the result lands in req.valid[part]. */
export const validate =
  (schema, part = 'body') =>
  (req, _res, next) => {
    req.valid ??= {};
    req.valid[part] = schema.parse(req[part] ?? {});
    next();
  };
