import { S3Client, PutObjectCommand, HeadObjectCommand, GetObjectCommand, ListObjectsV2Command, DeleteObjectCommand } from "@aws-sdk/client-s3";
import { randomUUID } from "node:crypto";

const {R2_ACCOUNT_ID,R2_ACCESS_KEY_ID,R2_SECRET_ACCESS_KEY,R2_BUCKET,GITHUB_RUN_ID}=process.env;
for (const [k,v] of Object.entries({R2_ACCOUNT_ID,R2_ACCESS_KEY_ID,R2_SECRET_ACCESS_KEY,R2_BUCKET})) {
  if (!v) throw new Error("Missing required GitHub Actions secret/environment: "+k);
}
const client=new S3Client({
  region:"auto",
  endpoint:"https://"+R2_ACCOUNT_ID+".r2.cloudflarestorage.com",
  credentials:{accessKeyId:R2_ACCESS_KEY_ID,secretAccessKey:R2_SECRET_ACCESS_KEY},
});
const key="market-data/diagnostics/credential-check-"+(GITHUB_RUN_ID||randomUUID())+"-"+randomUUID()+".json";
const payload=JSON.stringify({type:"NIFTYSCOPE_R2_CONNECTIVITY_TEST",createdAt:new Date().toISOString(),synthetic:true,description:"Temporary connectivity test only; not market history."});
let uploaded=false;
try {
  await client.send(new PutObjectCommand({Bucket:R2_BUCKET,Key:key,Body:payload,ContentType:"application/json"}));
  uploaded=true;
  const head=await client.send(new HeadObjectCommand({Bucket:R2_BUCKET,Key:key}));
  if(Number(head.ContentLength)!==Buffer.byteLength(payload)) throw new Error("R2 HEAD size mismatch.");
  const got=await client.send(new GetObjectCommand({Bucket:R2_BUCKET,Key:key}));
  const text=await got.Body.transformToString();
  if(text!==payload) throw new Error("R2 GET content mismatch.");
  const listed=await client.send(new ListObjectsV2Command({Bucket:R2_BUCKET,Prefix:key,MaxKeys:5}));
  if(!(listed.Contents||[]).some(x=>x.Key===key)) throw new Error("R2 LIST did not return the uploaded test object.");
  console.log(JSON.stringify({status:"PASS",bucket:R2_BUCKET,put:true,head:true,get:true,list:true,bytes:Buffer.byteLength(payload),testObject:key,syntheticOnly:true}));
} finally {
  if(uploaded) {
    await client.send(new DeleteObjectCommand({Bucket:R2_BUCKET,Key:key}));
    console.log("Temporary R2 test object deleted after verification.");
  }
}
