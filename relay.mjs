import {createInbox} from "./server.mjs";
import {pathToFileURL} from "node:url";

// Only the configured insert endpoint is reachable. No storage or application logs here.
export function forward(origin,request=fetch){
 if(!/^https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev$/.test(origin))throw Error("Invalid inbox binding");
 const endpoint=origin+"/v1/reports";
 return async data=>{
   const response=await request(endpoint,{
     method:"POST",headers:{"content-type":"application/json"},
     body:JSON.stringify(data),redirect:"error",signal:AbortSignal.timeout(9000)
   });
   if(response.status===409)return false;
   if(response.status!==200||await response.text()!==data.id)throw Error("Unconfirmed delivery");
   return true;
 };
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 const http=createInbox(forward(process.env.INBOX_ORIGIN));
 http.listen(Number(process.env.PORT||10000),"0.0.0.0");
 process.on("SIGTERM",()=>http.close());
}
