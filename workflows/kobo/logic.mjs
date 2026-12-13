// These functions are embedded verbatim in n8n Code nodes by build.mjs.
export function scope(config) {
  function uuid(value) {
    return typeof value === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(value)
      && value !== '00000000-0000-0000-0000-000000000000';
  }
  if (!uuid(config.project) || typeof config.formUid !== 'string'
      || !/^[A-Za-z0-9_-]{6,64}$/.test(config.formUid)) {
    throw Error('Set the Kobo form UID and lowercase Overmap project UUID.');
  }
  if (![config.koboCount, config.assetCount].every(n => Number.isInteger(n) && n >= 1 && n <= 99)) {
    throw Error('Enter independent totals of 1 to 99 for each complete register.');
  }
  if (!Array.isArray(config.links)) throw Error('Supply an array of reviewed links.');
  const tags = new Set(), ids = new Set();
  for (const pair of config.links) {
    if (!Array.isArray(pair) || pair.length !== 2) throw Error('Expected equipment tag and asset UUID.');
    const [tag, id] = pair;
    if (typeof tag !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/.test(tag)
        || !uuid(id) || tags.has(tag) || ids.has(id)) {
      throw Error('Verify unique, case-sensitive equipment tags and lowercase asset UUIDs.');
    }
    tags.add(tag);
    ids.add(id);
  }
  return config;
}

export function approvedRegister(config, rows) {
  if (rows.length !== config.koboCount || rows.length >= 100) {
    throw Error('Kobo count differs or exceeds scope. Check access, changes and paging.');
  }
  const ids = new Set(), register = [];
  for (const row of rows) {
    const id = String(row._id);
    if (!['string', 'number'].includes(typeof row._id) || !/^[1-9][0-9]*$/.test(id)
        || !Number.isSafeInteger(Number(id)) || ids.has(id)) throw Error('Missing or duplicate Kobo row ID.');
    ids.add(id);
    const status = row._validation_status;
    if (status === null || (status && typeof status === 'object'
         && !Array.isArray(status) && Object.keys(status).length === 0)) continue;
    if (!status || typeof status !== 'object' || Array.isArray(status)) {
      throw Error('Expected raw Kobo API validation data. Check required fields and reformatting.');
    }
    if (['validation_status_not_approved','validation_status_on_hold'].includes(status.uid)) continue;
    if (status.uid !== 'validation_status_approved') throw Error('Unknown Kobo validation code.');
    if (typeof row.external_id !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/.test(row.external_id)) {
      throw Error('Approved registration needs a stable top-level external_id.');
    }
    register.push({tag:row.external_id, submission:id});
  }
  return {config, register, excluded:rows.length-register.length};
}

export function reconcile(snapshot, response) {
  const {config, register, excluded} = snapshot;
  if (response.statusCode !== 200 || !Array.isArray(response.body)
      || response.body.length !== config.assetCount || response.body.length >= 100
      || !response.headers || typeof response.headers !== 'object' || Array.isArray(response.headers)
      || Object.keys(response.headers).some(key => ['link', 'content-range'].includes(key.toLowerCase()))) {
    throw Error('Check complete Overmap asset list, total, permissions and paging.');
  }
  const assets = new Set();
  for (const row of response.body) {
    if (row.project !== config.project || typeof row.uuid !== 'string'
        || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(row.uuid)
        || row.uuid === '00000000-0000-0000-0000-000000000000' || assets.has(row.uuid)) {
      throw Error('Check project and unique Overmap asset UUIDs.');
    }
    assets.add(row.uuid);
  }
  const byTag = new Map(), byAsset = new Map();
  for (const [tag, id] of config.links) byAsset.set(id,tag);
  for (const {tag,submission} of register) {
    if (!byTag.has(tag)) byTag.set(tag,[]);
    byTag.get(tag).push(submission);
  }
  const mapping = new Map(config.links);
  const tags = Array.from(new Set([...byTag.keys(), ...mapping.keys()])).sort();
  const decisions = [];
  for (const tag of tags) {
    const submissions = (byTag.get(tag) || []).sort();
    const asset = mapping.get(tag) || null;
    const issues = [];
    if (!submissions.length) issues.push('no_approved_registration');
    if (submissions.length > 1) issues.push('duplicate_approved_tag');
    if (!asset) issues.push('missing_mapping');
    else if (!assets.has(asset)) issues.push('mapped_asset_absent');
    decisions.push({tag, submissions, asset, issues});
  }
  for (const asset of Array.from(assets).sort()) {
    if (!byAsset.has(asset)) decisions.push({tag:null, submissions:[], asset, issues:['unmapped_asset']});
  }
  const matched = decisions.filter(row=>row.issues.length===0).length;
  return {
    project:config.project, formUid:config.formUid,
    registrations:config.koboCount, approved:register.length, excluded,
    assets:assets.size, matched, needsReview:decisions.length-matched, decisions
  };
}
