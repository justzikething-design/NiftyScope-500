import {mkdir,writeFile} from "node:fs/promises";
import {gunzipSync} from "node:zlib";
import {S3Client,ListObjectsV2Command,GetObjectCommand} from "@aws-sdk/client-s3";

const account=process.env.CLOUDFLARE_ACCOUNT_ID;
const accessKeyId=process.env.R2_ACCESS_KEY_ID;
const secretAccessKey=process.env.R2_SECRET_ACCESS_KEY;
const bucket=process.env.R2_BUCKET||"niftyscope-market-data";
if(!account||!accessKeyId||!secretAccessKey)throw new Error("Missing Cloudflare R2 S3 credentials.");
const client=new S3Client({region:"auto",endpoint:"https://"+account+".r2.cloudflarestorage.com",credentials:{accessKeyId,secretAccessKey}});
const targets=["RELIANCE","TCS"];
const prefix="market-data/v1/symbols/";
async function bytes(body){return Buffer.from(await body.transformToByteArray());}
async function readObject(key){
 const result=await client.send(new GetObjectCommand({Bucket:bucket,Key:key}));
 const compressed=await bytes(result.Body);
 const raw=key.endsWith(".gz")?gunzipSync(compressed):compressed;
 return {raw,compressedBytes:compressed.length,etag:result.ETag||null,lastModified:result.LastModified?.toISOString?.()||null};
}
function parseJsonl(raw,symbol){
 const lines=raw.toString("utf8").split(/\r?\n/).filter(Boolean),rows=[];
 for(let i=0;i<lines.length;i++){try{rows.push(JSON.parse(lines[i]));}catch(e){throw new Error(symbol+" invalid JSONL at line "+(i+1)+": "+e.message);}}
 return rows;
}
function auditRows(symbol,rows){
 const byTf={},duplicates={},invalid=[],timestamps={};
 for(const row of rows){
  const tf=Number(row.timeframe_minutes),at=String(row.candle_at||"");
  if(!Number.isFinite(tf)||!at||!Number.isFinite(Date.parse(at))){invalid.push({timeframe_minutes:row.timeframe_minutes,candle_at:at,reason:"invalid timeframe or timestamp"});continue;}
  const o=Number(row.open_paise)/100,h=Number(row.high_paise)/100,l=Number(row.low_paise)/100,c=Number(row.close_paise)/100;
  if(![o,h,l,c].every(Number.isFinite)||h<Math.max(o,c)||l>Math.min(o,c)||h<l){invalid.push({timeframe_minutes:tf,candle_at:at,reason:"invalid OHLC"});continue;}
  byTf[tf]??={count:0,first:at,last:at};
  const stat=byTf[tf];stat.count++;if(at<stat.first)stat.first=at;if(at>stat.last)stat.last=at;
  const key=tf+"|"+at;if(timestamps[key])duplicates[key]=(duplicates[key]||1)+1;timestamps[key]=true;
 }
 return {symbol,totalRows:rows.length,timeframes:byTf,duplicateKeys:Object.keys(duplicates).length,invalidRows:invalid.length,invalidSamples:invalid.slice(0,10)};
}
const objects=[];let continuationToken;
do{
 const page=await client.send(new ListObjectsV2Command({Bucket:bucket,Prefix:prefix,ContinuationToken:continuationToken}));
 for(const item of page.Contents||[])objects.push({key:item.Key,size:item.Size,lastModified:item.LastModified?.toISOString?.()||null});
 continuationToken=page.IsTruncated?page.NextContinuationToken:undefined;
}while(continuationToken);
const objectKeys=new Set(objects.map(x=>x.key));
const results=[];
for(const symbol of targets){
 const key=prefix+symbol+".jsonl.gz";
 if(!objectKeys.has(key)){results.push({symbol,key,found:false});continue;}
 const object=await readObject(key),rows=parseJsonl(object.raw,symbol);
 results.push({symbol,key,found:true,size:object.compressedBytes,etag:object.etag,lastModified:object.lastModified,...auditRows(symbol,rows)});
}
let manifest=null,manifestError=null;
try{const x=await readObject("market-data/v1/manifest.json");manifest=JSON.parse(x.raw.toString("utf8"));}catch(e){manifestError=String(e.message||e);}
const report={checked_at:new Date().toISOString(),bucket,prefix,objectCount:objects.length,objects:objects.map(x=>({key:x.key,size:x.size,lastModified:x.lastModified})),targets:results,manifest:manifest?{dataset:manifest.dataset,exported_at:manifest.exported_at,files:manifest.files}:null,manifestError};
await mkdir("out",{recursive:true});await writeFile("out/r2-two-stock-audit.json",JSON.stringify(report,null,2));
console.log("R2_AUDIT "+JSON.stringify({objectCount:report.objectCount,targets:results.map(x=>({symbol:x.symbol,found:x.found,totalRows:x.totalRows,timeframes:x.timeframes,duplicateKeys:x.duplicateKeys,invalidRows:x.invalidRows})),manifest:!!manifest,manifestError}));
if(results.some(x=>!x.found||x.invalidRows||x.duplicateKeys))process.exitCode=2;
