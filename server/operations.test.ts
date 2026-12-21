import { afterAll, beforeAll, beforeEach, expect, test, vi } from 'vitest';
import express from 'express';
import {randomBytes} from 'node:crypto';
import type {Server} from 'node:http';
import type {AddressInfo} from 'node:net';
import {PgDialect} from 'drizzle-orm/pg-core';
import {mountOperations} from './operations';
const execute=vi.hoisted(()=>vi.fn());
vi.mock('./catalogDb.js',()=>({getCatalogDb:()=>({execute})}));
const app=express();app.use(express.json());
mountOperations(app,(_req,_res,next)=>next(),(req,res,next)=>{
  if(req.get('x-test-role')==='owner')next();else res.sendStatus(401);
});
let server:Server,url:string;
beforeAll(async()=>{
 await new Promise<void>(resolve=>{server=app.listen(0,'127.0.0.1',resolve)});
 url='http://127.0.0.1:'+(server.address() as AddressInfo).port;
});
beforeEach(()=>execute.mockReset());
afterAll(()=>server.close());
const dialect=new PgDialect();
const query=(n:number)=>dialect.sqlToQuery(execute.mock.calls[n][0]);
function post(path:string,data:unknown,headers:Record<string,string>={}){
 return fetch(url+path,{method:'POST',headers:{'content-type':'application/json',...headers},body:JSON.stringify(data)});
}
test('guests cannot view owner or merchant data',async()=>{
 for(const path of ['/admin/operations','/merchant/dashboard'])expect((await fetch(url+path)).status).toBe(401);
 expect((await post('/merchant/product',{id:1})).status).toBe(401);
 expect(execute).not.toHaveBeenCalled();
});
test('merchant password and session are stored hashed and cannot enter owner routes',async()=>{
 const account={login:'test_vendor',name:'متجر اختبار',password:randomBytes(24).toString('hex')};
 execute.mockResolvedValueOnce([]);
 expect((await post('/admin/merchants',account,{'x-test-role':'owner'})).status).toBe(200);
 const hashed=query(0).params[2];expect(hashed).not.toContain(account.password);
 execute.mockResolvedValueOnce([{id:'seller-one',password_hash:hashed}]).mockResolvedValueOnce([]);
 const r=await post('/merchant/login',account);
 expect(r.status).toBe(200);
 const cookie=r.headers.get('set-cookie')!;
 expect(cookie).toMatch(/HttpOnly/i);
 expect(cookie).not.toContain(query(2).params[0]);
 expect((await fetch(url+'/admin/operations',{headers:{cookie}})).status).toBe(401);
});
test('merchant queries bind the server identity and do not select the complete order',async()=>{
 const cookie='nasj_vendor='+randomBytes(32).toString('hex');
 execute.mockResolvedValueOnce([{id:'seller-one',name:'shop'}]).mockResolvedValue([]);
 expect((await fetch(url+'/merchant/dashboard?merchant=other',{headers:{cookie}})).status).toBe(200);
 expect(query(1).params).toEqual(['seller-one']);
 expect(query(3).params).toEqual(['seller-one']);
 expect(query(3).sql).toContain('jsonb_agg(line.item)');
 expect(query(3).sql).not.toMatch(/owner_id|issue|amount|city/);
 execute.mockResolvedValueOnce([{id:'seller-one',name:'shop'}]);
 const r=await post('/merchant/product',{id:42,merchant:'other',title:'قطعة',category:0,price:10,before:null,image:'https://example.com/p.jpg'},{cookie});
 expect(r.status).toBe(404);
 expect(query(5).params).toContain('seller-one');
 expect(query(5).params).not.toContain('other');
});
test('coupon validation uses server data and rejects invalid rates',async()=>{
 expect((await post('/admin/coupons',{code:'TEST',percent:110,expiry:'2027-12-31',active:true},{'x-test-role':'owner'})).status).toBe(400);
 execute.mockResolvedValueOnce([{code:'TEST',percent:10}]);
 expect(await (await post('/coupon',{code:'test',percent:90})).json()).toEqual({code:'TEST',percent:10});
 expect(query(0).params).toEqual(['TEST']);
 expect(query(0).sql).toContain('until_date');
});
