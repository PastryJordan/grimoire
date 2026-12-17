#!/usr/bin/env python3
"""Writes sw.js: a fresh version stamp plus the list of files the app needs offline.
Run after every change, before committing:  python3 tools/build.py"""
import hashlib,json,os
root=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
files=['./','index.html','grim.js','manifest.webmanifest','vendor/jspdf.umd.min.js','vendor/fonts.css']
for d in ['vendor/fonts','icons','cards']:
    files+=sorted(f'{d}/{f}' for f in os.listdir(os.path.join(root,d)))
h=hashlib.sha256()
for f in files[1:]:h.update(open(os.path.join(root,f),'rb').read())
ver=h.hexdigest()[:10]
# the e-reader (foliate-js + pdf.js) lives in its own cache, kept across app updates until it changes
lib=[]
for dp,dn,fn in os.walk(os.path.join(root,'vendor/foliate')):
    dn.sort()
    if os.path.basename(dp)=='cmaps':continue
    for f in sorted(fn):lib.append(os.path.relpath(os.path.join(dp,f),root).replace(os.sep,'/'))
lh=hashlib.sha256()
for f in lib:lh.update(f.encode());lh.update(open(os.path.join(root,f),'rb').read())
libver=lh.hexdigest()[:10]
t=open(os.path.join(root,'tools/sw.template.js')).read()
open(os.path.join(root,'sw.js'),'w').write(t.replace("'__VERSION__'",repr(ver)).replace('__SHELL__',json.dumps(files)).replace("'__LIBVER__'",repr(libver)).replace('__LIB__',json.dumps(lib)))
print('sw.js version',ver,'·',len(files),'files · reader',libver,'·',len(lib),'files')
