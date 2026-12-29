import { gzipSync, gunzipSync, zlibSync, unzlibSync } from "fflate";
function transform(method, data, options) {
  if (!method) throw Error("Web 仅支持 gzip 和 deflate");
  return Buffer.from(method(Buffer.from(data), options));
}
export const compressDataSync = (data, type, options) =>
  transform(
    { __proto__: null, gzip: gzipSync, deflate: zlibSync }[type],
    data,
    options
  );
export const decompressDataSync = (data, type) =>
  transform(
    { __proto__: null, gzip: gunzipSync, deflate: unzlibSync }[type],
    data
  );
export const compressData = async (...args) => compressDataSync(...args);
export const decompressData = async (...args) => decompressDataSync(...args);
