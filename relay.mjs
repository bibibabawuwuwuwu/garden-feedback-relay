import {createInbox} from "./server.mjs";
import {pathToFileURL} from "node:url";

// Only these two fixed paths on the configured Worker are reachable.
export function forward(origin,request=fetch){
 if(!/^https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev$/.test(origin))throw Error("Invalid inbox binding");
 const post=(path,body)=>request(origin+path,{
   method:"POST",headers:{"content-type":"application/json"},
   body,redirect:"error",cache:"no-store",signal:AbortSignal.timeout(9000)
 });
 const put=async data=>{
   const response=await post("/v1/reports",JSON.stringify(data));
   if(response.status===409)return false;
   if(response.status!==200||await response.text()!==data.id)throw Error("Unconfirmed delivery");
   return true;
 };
 put.activate=body=>post("/v1/activate",body);
 return put;
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 const http=createInbox(forward(process.env.INBOX_ORIGIN));
 http.listen(Number(process.env.PORT||10000),"0.0.0.0");
 process.on("SIGTERM",()=>http.close());
}
